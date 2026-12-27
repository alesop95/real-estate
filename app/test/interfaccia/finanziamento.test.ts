// Le prove del modello dell'area del finanziamento.
//
// Tre cose contano piu' delle altre: che salvare da qui non tocchi cio' che appartiene ad altri,
// che rata e DSCR siano gli stessi delle altre aree, e che cio' che non si puo' calcolare porti un
// motivo invece di uno zero.

import { describe, expect, it } from "vitest";

import type { Ipotesi } from "../../src/condiviso/immobile";
import { conSezione, leggiAnalisi, leggiOperazione, SEZIONE } from "../../src/condiviso/ipotesi";
import { FINANZIAMENTO_PREDEFINITO, SIMULATORE_PREDEFINITO } from "../../src/condiviso/predefiniti.generate";
import { leggiPercentuale } from "../../src/interfaccia/controlli";
import { valutaOperazione } from "../../src/motore/analisi";
import { GRADINI_MASSIMI, MESI_MASSIMI_SIMULAZIONE, REGIMI } from "../../src/motore/parametri.generati";
import type { Finanziamento, IpotesiSimulatore } from "../../src/motore/tipi";
import { conCosto, schedaDa as schedaCosto, versoInvio as inviaCosto } from "../../src/sezioni/costo/modello";
import { durata, tasso } from "../../src/sezioni/finanziamento/formato";
import {
  conGradino,
  conGradinoNuovo,
  conMutuo,
  conSimulatore,
  perAnno,
  quadro,
  schedaDa,
  senzaGradino,
  tassoDalGradino,
  versoInvio,
} from "../../src/sezioni/finanziamento/modello";

import { immobileFinto } from "./finti";

function conMutuoDi(
  finanziamento: Partial<Finanziamento> = {},
  simulatore: Partial<IpotesiSimulatore> = {},
  altre: Ipotesi = {},
) {
  return immobileFinto({
    ipotesi: {
      ...altre,
      [SEZIONE.finanziamento]: { ...FINANZIAMENTO_PREDEFINITO, importo: 120_000, ...finanziamento },
      [SEZIONE.simulatore]: { ...SIMULATORE_PREDEFINITO, ...simulatore },
    },
  });
}

const quadroDi = (...argomenti: Parameters<typeof conMutuoDi>) => {
  const immobile = conMutuoDi(...argomenti);
  return quadro(schedaDa(immobile), immobile);
};

describe("quest'area non tocca cio' che non governa", () => {
  it("conserva colonne, sezioni altrui e campi che nessuno legge", () => {
    const altre = {
      [SEZIONE.verifiche]: { v01: { stato: "fatto", note: "visura" } },
      [SEZIONE.gestione]: { canone_mensile: 650 },
      terze_parti: { chiunque: "non si tocca" },
    };
    const immobile = conMutuoDi({}, {}, altre);
    immobile.ipotesi = conSezione(immobile.ipotesi, SEZIONE.simulatore, { campo_futuro: 7 });
    const inviato = versoInvio(conMutuo(schedaDa(immobile), { durata_anni: 20 }), immobile);
    expect(inviato.ipotesi).toMatchObject(altre);
    expect(inviato.ipotesi[SEZIONE.simulatore]).toMatchObject({ campo_futuro: 7 });
    expect(inviato.ipotesi[SEZIONE.finanziamento]).toMatchObject({ importo: 120_000, durata_anni: 20 });
    expect(inviato.prezzo).toBe(immobile.prezzo);
    expect(inviato.stato).toBe(immobile.stato);
  });

  it("vede l'importo scritto dall'area del costo, e questa conserva il simulatore", () => {
    const immobile = conMutuoDi({}, { versamento_mensile: 100 });
    const costo = schedaCosto(immobile);
    const salvato = inviaCosto(
      conCosto({ ...costo, finanziamento: { ...costo.finanziamento, importo: 90_000 } }, "altri_costi", 10),
      immobile,
    );
    const scheda = schedaDa({ ...immobile, ipotesi: salvato.ipotesi });
    expect(scheda.finanziamento.importo).toBe(90_000);
    expect(scheda.simulatore.versamento_mensile).toBe(100);
  });

  it("un giro completo non perde e non inventa nulla", () => {
    const immobile = conMutuoDi({}, { gradini: [{ dal_mese: 13, variazione: -0.005 }], surroga_tasso_annuo: 0.02 });
    expect(versoInvio(schedaDa(immobile), immobile).ipotesi).toEqual(immobile.ipotesi);
  });
});

describe("la bozza arriva pulita al motore", () => {
  it("riporta anni e mesi a interi dentro i limiti, e un tasso illeggibile non diventa zero", () => {
    let s = schedaDa(conMutuoDi());
    s = conMutuo(s, { tasso_annuo: Number.NaN, durata_anni: 12.4 });
    s = conSimulatore(s, { versamento_mensile: -50, mese_versamento_unico: 1e9, surroga_mese: 7.6 });
    expect(s.finanziamento).toMatchObject({ tasso_annuo: Number.NaN, durata_anni: 12 });
    expect(s.simulatore).toMatchObject({ versamento_mensile: 0, mese_versamento_unico: 600, surroga_mese: 8 });
  });

  it("ordina i gradini per mese e lascia fuori quelli incompleti", () => {
    const immobile = conMutuoDi({ tipo: "variabile" });
    let s = conGradinoNuovo(conGradinoNuovo(conGradinoNuovo(schedaDa(immobile))));
    expect(s.simulatore.gradini.map((g) => g.dal_mese)).toEqual([13, 25, 37]);
    s = conGradino(s, 0, { dal_mese: 60, variazione: 0.02 });
    s = conGradino(s, 1, { variazione: 0.01 });
    const inviato = versoInvio(s, immobile).ipotesi[SEZIONE.simulatore] as IpotesiSimulatore;
    expect(inviato.gradini).toEqual([
      { dal_mese: 25, variazione: 0.01 },
      { dal_mese: 60, variazione: 0.02 },
    ]);
    const q = quadro(s, immobile);
    expect(q.avvisi.join(" ")).toMatch(/senza variazione/);
    expect(q.confronto?.simulato.rate[59].tassoAnnuo).toBeCloseTo(0.052, 12);
    expect(senzaGradino(s, 2).simulatore.gradini).toHaveLength(2);
  });

  it("dice il tasso di arrivo di un gradino, che non scende sotto zero", () => {
    const s = schedaDa(conMutuoDi());
    expect(tassoDalGradino(s, { dal_mese: 13, variazione: 0.01 }).valore).toBeCloseTo(0.042, 12);
    expect(tassoDalGradino(s, { dal_mese: 13, variazione: -0.1 }).valore).toBe(0);
    expect(tassoDalGradino(s, { dal_mese: 13, variazione: null }).valore).toBeNull();
  });

  it("non supera il numero massimo di gradini", () => {
    let s = schedaDa(conMutuoDi());
    for (let i = 0; i < GRADINI_MASSIMI + 2; i += 1) s = conGradinoNuovo(s);
    expect(s.simulatore.gradini).toHaveLength(GRADINI_MASSIMI);
  });
});

describe("rata, LTV e DSCR", () => {
  const gestione = { [SEZIONE.gestione]: { canone_mensile: 650 } };

  it("coincidono con la valutazione che usano le altre aree", () => {
    const immobile = conMutuoDi({}, {}, gestione);
    const q = quadro(schedaDa(immobile), immobile);
    const v = valutaOperazione(leggiOperazione(immobile), leggiAnalisi(immobile.ipotesi));
    expect(q.rataMensile).toBe(v.rataMensile);
    expect(q.dscr.valore).toBe(v.metriche.dscr);
    expect(q.redditoCopreRata).toBe(v.metriche.dscr >= 1);
    // La rata per il numero di mesi, meno il capitale: gli interessi rifatti per un'altra strada.
    expect(q.interessiTotali).toBeCloseTo(v.rataMensile * 300 - 120_000, 4);
    expect(q.piani.map((p) => p.chiave)).toEqual(["base"]);
  });

  it("il tasso effettivo supera quello nominale per via degli oneri", () => {
    const q = quadroDi();
    expect(q.tassoEffettivo.valore).toBeGreaterThan(0.032);
    expect(q.tassoEffettivo.valore).toBeLessThan(0.05);
    expect(quadroDi({ importo: 100 }).tassoEffettivo.manca).toMatch(/oneri/);
  });

  it("non scrive un tasso effettivo a zero quando gli oneri sono quasi quanto l'importo", () => {
    // La ricerca del tasso non trova un cambio di segno e il motore risponde zero, sotto il TAN.
    for (const tasso_annuo of [0, 0.032]) {
      const q = quadroDi({ importo: 803, tasso_annuo });
      expect(q.tassoEffettivo).toEqual({ valore: null, manca: "non calcolabile" });
    }
    expect(quadroDi({ tasso_annuo: 0, istruttoria: 0, perizia: 0, polizza_annua: 0 }).tassoEffettivo.valore).toBeGreaterThan(0);
  });

  it("senza tasso non calcola nulla, e salvando resta quello di prima", () => {
    const immobile = conMutuoDi({ tasso_annuo: 0.041 }, { surroga_tasso_annuo: 0.02 }, gestione);
    const s = conMutuo(schedaDa(immobile), { tasso_annuo: Number.NaN });
    const q = quadro(s, immobile);
    expect(q.manca.join()).toMatch(/tasso annuo/);
    expect([q.rataMensile, q.interessiTotali, q.dscr.valore, q.tassoEffettivo.valore]).toEqual(Array(4).fill(null));
    expect(q.surroga.stato).toBe("non calcolabile");
    expect(q.piani).toEqual([]);
    expect(versoInvio(s, immobile).ipotesi).toEqual(immobile.ipotesi);
  });

  it.each(REGIMI)("il DSCR coincide con la valutazione nel regime %s", (regime) => {
    const ricavi = { regime, canone_mensile: 650, ricavi_lordi_brevi_annui: 14_000 };
    const immobile = conMutuoDi({}, {}, { [SEZIONE.gestione]: ricavi });
    const v = valutaOperazione(leggiOperazione(immobile), leggiAnalisi(immobile.ipotesi));
    expect(quadro(schedaDa(immobile), immobile).dscr.valore).toBe(v.metriche.dscr);
    const senza = conMutuoDi({}, {}, { [SEZIONE.gestione]: { regime } });
    expect(quadro(schedaDa(senza), senza).dscr.manca).toMatch(/canone|locazione breve/);
  });

  it("distingue le tre fasce del rapporto fra mutuo e prezzo", () => {
    expect(quadroDi({ importo: 144_000 }).fasciaLtv).toBe("ordinaria");
    expect(quadroDi({ importo: 145_000 }).fasciaLtv).toBe("con garanzia");
    expect(quadroDi({ importo: 181_000 }).fasciaLtv).toBe("oltre la garanzia");
  });

  it("dice che cosa manca invece di mostrare zero o infinito", () => {
    const vuoto = immobileFinto({ prezzo: 0, rendita_catastale: 0 });
    const q = quadro(schedaDa(vuoto), vuoto);
    expect(q.manca.join()).toMatch(/importo/);
    expect([q.rataMensile, q.interessiTotali, q.confronto]).toEqual([null, null, null]);
    expect([q.ltv.manca, q.dscr.manca, q.tassoEffettivo.manca]).toEqual(Array(3).fill("senza mutuo"));
    expect(q.piani).toEqual([]);

    expect(quadroDi().dscr.manca).toBe("manca: canone");
    expect(quadroDi({ durata_anni: 0 }).manca).toEqual(["la durata in anni"]);
    const senzaDati = { ...conMutuoDi({}, {}, gestione), prezzo: 0, rendita_catastale: 0 };
    const r = quadro(schedaDa(senzaDati), senzaDati);
    expect(r.ltv.manca).toBe("manca: prezzo");
    expect(r.dscr.manca).toBe("manca: prezzo, rendita catastale");
  });
});

describe("il confronto fra piano base e piano simulato", () => {
  it("non c'e' finche' non si dichiara un evento", () => {
    expect(quadroDi().confronto).toBeNull();
    expect(quadroDi({}, { effetto: "riduci_rata" }).confronto).toBeNull();
  });

  it("un versamento mensile toglie mesi e interessi", () => {
    const c = quadroDi({}, { versamento_mensile: 200 }).confronto!;
    expect(c.interessiRisparmiati).toBeCloseTo(c.base.interessiTotali - c.simulato.interessiTotali, 4);
    expect(c.interessiRisparmiati).toBeGreaterThan(0);
    expect(c.mesiRisparmiati).toBe(300 - c.simulato.mesiEffettivi);
    expect(c.mesiRisparmiati).toBeGreaterThan(0);
  });

  it("con la conversione composta la base usa la stessa conversione", () => {
    // Un gradino a zero e' un evento che non cambia nulla: se la base avesse un'altra conversione
    // comparirebbe un risparmio che nessuno ha fatto.
    const q = quadroDi({}, { conversione: "composta", gradini: [{ dal_mese: 13, variazione: 0 }] });
    expect(q.confronto?.interessiRisparmiati).toBe(0);
    expect(q.confronto?.mesiRisparmiati).toBe(0);
    expect(q.rataComposta).toBeLessThan(q.rataMensile!);
  });

  it("se il piano non si chiude non dichiara risparmi", () => {
    const q = quadroDi({ tipo: "variabile" }, { gradini: [{ dal_mese: 2, variazione: 0.06 }] });
    expect(q.confronto?.simulato.siChiude).toBe(false);
    expect(q.confronto?.simulato.mesiEffettivi).toBe(MESI_MASSIMI_SIMULAZIONE);
    expect(q.confronto?.interessiRisparmiati).toBeNull();
    expect(q.confronto?.mesiRisparmiati).toBeNull();
  });

  it("avvisa di cio' che non ha effetto o si contraddice", () => {
    const avvisi = quadroDi(
      { durata_anni: 10 },
      {
        versamento_unico: 5_000,
        mese_versamento_unico: 200,
        gradini: [
          { dal_mese: 13, variazione: 0 },
          { dal_mese: 13, variazione: 0 },
          { dal_mese: 300, variazione: 0.01 },
        ],
      },
    ).avvisi.join("\n");
    expect(avvisi).toMatch(/tasso fisso/);
    expect(avvisi).toMatch(/stesso mese/);
    expect(avvisi).toMatch(/una tantum cade dopo/);
    expect(avvisi).toMatch(/gradino parte dopo/);
    expect(quadroDi().avvisi).toEqual([]);
  });
});

describe("la surroga", () => {
  it("senza un tasso offerto non calcola nulla, ma zero e' un tasso", () => {
    expect(quadroDi().surroga).toEqual({ stato: "non dichiarata" });
    expect(quadroDi({}, { surroga_tasso_annuo: 0 }).surroga.stato).toBe("calcolata");
  });

  it("mostra insieme risparmio e pareggio", () => {
    const q = quadroDi({}, { surroga_tasso_annuo: 0.02, surroga_costi: 500 });
    if (q.surroga.stato !== "calcolata") throw new Error("attesa una surroga calcolata");
    const { esito, ratePerPareggio } = q.surroga;
    expect(esito.risparmioTotale).toBeCloseTo(esito.interessiResidui - esito.interessiNuovi - 500, 6);
    expect(esito.risparmioTotale).toBeGreaterThan(0);
    expect(ratePerPareggio).toBe(esito.mesePareggio! - 25 + 1);
    // Il piano della surroga e' una vista dello stesso calcolo e si chiude alla stessa scadenza.
    expect(q.piani.find((p) => p.chiave === "surroga")?.rate).toHaveLength(300);
  });

  it("riconosce la rata che scende mentre il debito costa di piu'", () => {
    const s = quadroDi({}, { surroga_tasso_annuo: 0.031, surroga_mesi: 480 }).surroga;
    if (s.stato !== "calcolata") throw new Error("attesa una surroga calcolata");
    expect(s.rataIngannevole).toBe(true);
    expect(s.ratePerPareggio).toBeNull();
  });

  it("a tasso e durata uguali non dice che la rata scende", () => {
    for (const surroga_mese of [13, 25, 37, 100]) {
      const s = quadroDi({}, { surroga_tasso_annuo: 0.032, surroga_costi: 500, surroga_mese }).surroga;
      expect(s).toMatchObject({ stato: "calcolata", rataIngannevole: false, esito: { risparmioRata: 0 } });
    }
  });

  it("spiega perche' non si calcola", () => {
    const tardi = quadroDi({ durata_anni: 10 }, { surroga_tasso_annuo: 0.02, surroga_mese: 121 }).surroga;
    expect(tardi).toMatchObject({ stato: "non calcolabile", motivo: expect.stringMatching(/mese 121/) });
    expect(quadroDi({ importo: 0 }, { surroga_tasso_annuo: 0.02 }).surroga.stato).toBe("non calcolabile");
  });
});

describe("le forme", () => {
  it("somma le rate per anno senza perdere nulla", () => {
    const rate = quadroDi({}, { versamento_unico: 10_000 }).confronto!.simulato.rate;
    const anni = perAnno(rate);
    expect(anni.reduce((t, a) => t + a.quotaCapitale, 0)).toBeCloseTo(120_000, 4);
    expect(anni.map((a) => a.versamentiExtra).filter((v) => v > 0)).toEqual([10_000]);
    expect(anni[3].versamentiExtra).toBe(10_000);
    expect(anni[anni.length - 1].debitoResiduo).toBe(0);
    expect(perAnno([])).toEqual([]);
  });

  it("scrive durate e tassi", () => {
    expect([0, 1, 12, 27, 300].map(durata)).toEqual(["0 mesi", "1 mese", "1 anno", "2 anni e 3 mesi", "25 anni"]);
    expect(tasso(0.0325)).toBe("3,25%");
  });

  it("legge una percentuale con la virgola e il segno, e rifiuta il resto", () => {
    expect(leggiPercentuale("-0,5", -0.2, 0.2)).toBeCloseTo(-0.005, 12);
    expect(leggiPercentuale("2.75", 0, 0.2)).toBeCloseTo(0.0275, 12);
    // Il vuoto puo' essere una scelta, cio' che non si legge no: chi salva deve distinguerli.
    expect(leggiPercentuale(" ", 0, 0.2)).toBeNull();
    for (const t of ["-", "abc", "1,2,3", "-1", "21", "1e1", "0x5"]) {
      expect(leggiPercentuale(t, 0, 0.2)).toBeNaN();
    }
  });
});
