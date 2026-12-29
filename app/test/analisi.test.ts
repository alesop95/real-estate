// Verifica del simulatore, della surroga e delle funzioni di analisi contro i vettori Python.
//
// Vale quanto detto in motore.test.ts. Dei piani e delle proiezioni i vettori registrano solo
// alcune righe, sempre compresa l'ultima, e quante erano: un errore a meta' di un piano
// arriva comunque nell'ultima riga e nei totali.

import { describe, expect, it } from "vitest";

import { SCENARI_PREDEFINITI, VARIAZIONI_PREZZO_PREDEFINITE } from "../src/condiviso/predefiniti.generate";
import {
  confrontoCompraOAffitta,
  confrontoRegimi,
  prezzoMassimo,
  proiezioneCashFlow,
  scenari,
  sensibilitaPrezzo,
  valutaOperazione,
} from "../src/motore/analisi";
import { pianoAmmortamento } from "../src/motore/motore";
import { EFFETTI_RIMBORSO, REVISIONE } from "../src/motore/parametri.generati";
import { baseDaOperazione, cashFlowRiferimento } from "../src/motore/rischio";
import { simulaMutuo, surroga } from "../src/motore/simulatore";
import type { IpotesiDecisione, IpotesiSimulatore, Operazione } from "../src/motore/tipi";
import { confronta } from "./confronto";
import vettori from "./vettori.analisi.json";

type Caso<I> = { n: number; ingresso: I; atteso: unknown };
type Documento = {
  revisioneParametri: string;
  tolleranzaRelativa: number;
  tolleranzaAssoluta: number;
  righeRegistrate: number[];
  simulatore: Caso<{ importo: number; tasso_annuo: number; mesi: number; ipotesi: IpotesiSimulatore }>[];
  surroga: Caso<[number, number, number, number, number, number, number]>[];
  analisi: Caso<{ operazione: Operazione; analisi: IpotesiDecisione }>[];
  confronto: Caso<{ operazione: Operazione; analisi: IpotesiDecisione }>[];
};

const documento = vettori as unknown as Documento;

function conRigheScelte<T extends object, K extends keyof T>(esito: T, campo: K) {
  const tutte = esito[campo] as unknown as unknown[];
  const scelte = documento.righeRegistrate.filter((i) => i < tutte.length - 1).map((i) => tutte[i]);
  return { ...esito, [campo]: [...scelte, ...tutte.slice(-1)], righe: tutte.length };
}

function scarti(atteso: unknown, trovato: unknown): string[] {
  const elenco: string[] = [];
  confronta(atteso, trovato, "", elenco, documento.tolleranzaRelativa, documento.tolleranzaAssoluta);
  return elenco;
}

function verifica<I>(casi: Caso<I>[], calcola: (ingresso: I) => unknown): void {
  const fallimenti = casi
    .map((c) => ({ n: c.n, elenco: scarti(c.atteso, calcola(c.ingresso)) }))
    .filter((c) => c.elenco.length)
    .map((c) => `caso ${c.n}\n    ${c.elenco.join("\n    ")}`);
  expect(fallimenti.join("\n  "), `${fallimenti.length} casi su ${casi.length} divergono`).toBe("");
}

function analizza({ operazione, analisi }: { operazione: Operazione; analisi: IpotesiDecisione }) {
  const base = baseDaOperazione(operazione, analisi);
  return {
    valutazione: valutaOperazione(operazione, analisi),
    regimi: confrontoRegimi(operazione, analisi),
    proiezione: conRigheScelte(proiezioneCashFlow(operazione, analisi), "anni"),
    prezzoMassimo: prezzoMassimo(operazione, analisi),
    sensibilita: sensibilitaPrezzo(operazione, analisi, VARIAZIONI_PREZZO_PREDEFINITE),
    scenari: scenari(operazione, analisi, SCENARI_PREDEFINITI),
    baseRischio: base,
    cashFlowRiferimento: cashFlowRiferimento(base),
  };
}

describe("simulatore e analisi contro i vettori del motore Python", () => {
  it("ha vettori della stessa revisione e in numero non banale", () => {
    expect(REVISIONE).toBe(documento.revisioneParametri);
    expect(documento.simulatore.length).toBeGreaterThan(30);
    expect(documento.surroga.length).toBeGreaterThan(10);
    expect(documento.analisi.length).toBeGreaterThan(60);
  });

  it("il confronto sa fallire: un valore alterato viene visto", () => {
    const caso = documento.analisi[0];
    const guasto = JSON.parse(JSON.stringify(caso.atteso)) as Record<string, any>;
    guasto.prezzoMassimo.prezzo += 0.001;
    guasto.regimi.righe[0].regime = "un regime che non esiste";
    const elenco = scarti(guasto, analizza(caso.ingresso));
    expect(elenco.map((s) => s.split(":")[0])).toEqual(["regimi.righe.0.regime", "prezzoMassimo.prezzo"]);
  });

  it("riproduce ogni piano simulato", () => {
    verifica(documento.simulatore, (i) =>
      conRigheScelte(simulaMutuo(i.importo, i.tasso_annuo, i.mesi, i.ipotesi), "rate"),
    );
  });

  it("riproduce ogni surroga, compresi i casi senza debito da trasferire", () => {
    verifica(documento.surroga, (i) => {
      const esito = surroga(...i);
      return esito === null ? null : conRigheScelte(esito, "rate");
    });
  });

  it("riproduce regimi, proiezione, prezzo, sensibilita', scenari e base del rischio", () => {
    verifica(documento.analisi, analizza);
  });

  it("riproduce il confronto con l'affitto, e i casi coprono i rami che lo cambiano", () => {
    const casi = documento.confronto;
    verifica(casi, ({ operazione, analisi }) => confrontoCompraOAffitta(operazione, analisi));
    const c = (prova: (i: (typeof casi)[number]["ingresso"]) => boolean) =>
      expect(casi.some((v) => prova(v.ingresso)), prova.toString()).toBe(true);
    const interessi = (i: (typeof casi)[number]["ingresso"]) =>
      i.operazione.finanziamento.importo * i.operazione.finanziamento.tasso_annuo;
    c((i) => i.analisi.abitazione_principale && interessi(i) > 4_500);
    c((i) => i.analisi.abitazione_principale && interessi(i) > 0 && interessi(i) < 4_000);
    c((i) => i.analisi.orizzonte_anni === 0);
    c((i) => i.analisi.orizzonte_anni === 1);
    c((i) => i.analisi.orizzonte_anni === i.operazione.finanziamento.durata_anni);
    c((i) => i.analisi.orizzonte_anni > i.operazione.finanziamento.durata_anni);
    c((i) => i.analisi.inflazione === 0);
    c((i) => i.operazione.finanziamento.importo === 0);
  });
});

describe("proprieta' che non dipendono dai vettori", () => {
  it("senza rimborsi e a tasso fermo il simulatore e' il piano di ammortamento, riga per riga", () => {
    const piano = pianoAmmortamento(90_000, 0.032, 25);
    for (const effetto of EFFETTI_RIMBORSO) {
      const { rate } = simulaMutuo(90_000, 0.032, 300, {
        conversione: "banca",
        effetto,
        versamento_mensile: 0,
        versamento_unico: 0,
        mese_versamento_unico: 37,
        gradini: [],
      });
      expect(rate.length).toBe(piano.length);
      rate.forEach((r, k) => {
        expect(Math.abs(r.rata - piano[k].rata)).toBeLessThan(1e-6);
        expect(Math.abs(r.interessi - piano[k].quotaInteressi)).toBeLessThan(1e-6);
        expect(Math.abs(r.debitoResiduo - piano[k].debitoResiduo)).toBeLessThan(1e-4);
      });
    }
  });

  it("il pareggio della surroga c'e' solo se a fine piano si risparmia davvero", () => {
    const allungata = surroga(90_000, 0.035, 300, 181, 0.033, 360, 0);
    expect(allungata?.risparmioTotale).toBeLessThan(0);
    expect(allungata?.mesePareggio).toBeNull();
  });

  it("pagato piu' debito finale fa importo piu' interessi, anche quando il piano non si chiude", () => {
    let aperti = 0;
    for (const { ingresso: i } of documento.simulatore) {
      const e = simulaMutuo(i.importo, i.tasso_annuo, i.mesi, i.ipotesi);
      if (e.rate.length && !e.siChiude) aperti += 1;
      expect(Math.abs(e.totalePagato + e.debitoFinale - i.importo - e.interessiTotali)).toBeLessThan(0.01);
    }
    expect(aperti).toBeGreaterThan(0);
  });
});
