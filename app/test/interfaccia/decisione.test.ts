// Le prove del modello dell'area della decisione.
//
// Il difetto che cercano non e' un errore di calcolo, che i vettori del motore presidiano gia', ma
// un numero mostrato quando non esiste: uno zero al posto di un canone mancante, un infinito al
// posto di "senza mutuo", un prezzo negativo dove nessun prezzo basta.

import { describe, expect, it } from "vitest";

import { SEZIONE } from "../../src/condiviso/ipotesi";
import { proiezioneCashFlow, valutaOperazione } from "../../src/motore/analisi";
import { cashFlowRiferimento, estrazioniDaSeme } from "../../src/motore/rischio";
import { verificheAperte as aperteImmobile, schedaDa as schedaImmobile } from "../../src/sezioni/immobile/modello";
import { rigaDi } from "../../src/sezioni/portafoglio/modello";
import {
  avvisiIndicatori,
  compraOAffitta,
  ESTRAZIONI,
  indicatori,
  ingressiDa,
  prezzoObiettivo,
  problemi,
  proiezione,
  righePrezzo,
  rischioDi,
  schedaDa,
  SEME,
  treScenari,
  verificheAperte,
  versoInvio,
} from "../../src/sezioni/decisione/modello";
import type { SchedaDecisione } from "../../src/sezioni/decisione/tipi";

import { immobileFinto } from "./finti";

const GESTIONE = { canone_mensile: 750 };
const MUTUO = { importo: 120_000, tasso_annuo: 0.032, durata_anni: 25, tipo: "fisso" };

function caso(sezioni: Record<string, unknown> = {}, colonne = {}) {
  return immobileFinto({
    ipotesi: { [SEZIONE.gestione]: GESTIONE, [SEZIONE.finanziamento]: MUTUO, ...sezioni },
    ...colonne,
  });
}

function prova(immobile = caso(), cambi: Partial<SchedaDecisione> = {}) {
  return ingressiDa({ ...schedaDa(immobile), ...cambi }, immobile);
}

const voce = (i: ReturnType<typeof prova>, nome: string) =>
  indicatori(i).find((v) => v.nome.includes(nome))!;

const estrazioni = estrazioniDaSeme(ESTRAZIONI, SEME);

describe("la bozza e il salvataggio", () => {
  it("scrive solo i propri campi e conserva sezioni altrui e campi sconosciuti", () => {
    const immobile = caso({
      [SEZIONE.verifiche]: { v01: { stato: "fatto", note: "vista" } },
      [SEZIONE.analisi]: { canone_concordato_mensile: 610, domani: "x" },
    });
    const { ipotesi, prezzo } = versoInvio({ ...schedaDa(immobile), orizzonte_anni: 15 }, immobile);
    expect(prezzo).toBe(immobile.prezzo);
    expect(ipotesi[SEZIONE.verifiche]).toEqual(immobile.ipotesi[SEZIONE.verifiche]);
    expect(ipotesi[SEZIONE.gestione]).toEqual(GESTIONE);
    const analisi = ipotesi[SEZIONE.analisi] as Record<string, unknown>;
    expect(analisi).toMatchObject({ canone_concordato_mensile: 610, domani: "x", orizzonte_anni: 15 });
    // Il predefinito dell'altro reddito, scritto da qui, passerebbe per una dichiarazione.
    expect(analisi).not.toHaveProperty("reddito_altro");
  });

  it("segnala refusi, frazioni di anno e valori non numerici", () => {
    const base = schedaDa(caso());
    expect(problemi(base)).toEqual([]);
    expect(problemi({ ...base, orizzonte_anni: 0 })[0]).toMatch(/Orizzonte.*intero fra 1 e 40/);
    expect(problemi({ ...base, orizzonte_anni: 2.5 })).toHaveLength(1);
    expect(problemi({ ...base, rendimento_obiettivo: 4 })).toHaveLength(1);
    expect(problemi({ ...base, inflazione: NaN, correlazione: -0.1 })).toHaveLength(2);
    expect(problemi({ ...base, rivalutazione_immobile: -0.01 })).toEqual([]);
  });

  it("al motore non arrivano mai anni frazionari ne' valori non finiti", () => {
    const { analisi } = prova(caso(), { orizzonte_anni: 12.4, inflazione: NaN });
    expect(analisi.orizzonte_anni).toBe(12);
    expect(analisi.inflazione).toBe(0.02);
  });
});

describe("gli indicatori", () => {
  it("sono quelli del motore, e gli stessi del portafoglio", () => {
    const immobile = caso();
    const i = prova(immobile);
    const v = valutaOperazione(i.operazione, i.analisi);
    const p = proiezioneCashFlow(i.operazione, i.analisi);
    const riga = rigaDi(immobile).metriche;
    expect(voce(i, "Rendimento netto").valore).toBe(riga.rendimentoNetto.valore);
    expect(voce(i, "Flusso di cassa").valore).toBe(riga.cashFlowAnnuo.valore);
    expect(voce(i, "DSCR").valore).toBe(v.metriche.dscr);
    expect(voce(i, "TIR").valore).toBe(p.tir);
    expect(voce(i, "VAN").valore).toBe(p.van);
  });

  it("su un immobile vuoto dicono che cosa manca, e nessuno vale zero", () => {
    const vuoto = immobileFinto({ prezzo: 0, rendita_catastale: 0 });
    for (const v of indicatori(prova(vuoto))) {
      expect(v.valore).toBeNull();
      expect(v.motivo).toMatch(/manca: .*canone/);
    }
  });

  it("senza mutuo il DSCR non e' un infinito", () => {
    const i = prova(caso({ [SEZIONE.finanziamento]: { importo: 0 } }));
    expect(voce(i, "DSCR")).toMatchObject({ valore: null, motivo: "senza mutuo" });
  });

  it("un flusso negativo non rientra, e lo si scrive", () => {
    const i = prova(caso({ [SEZIONE.gestione]: { canone_mensile: 300 } }));
    expect(voce(i, "Flusso di cassa").segno).toBe("negativo");
    expect(voce(i, "Rientro").valore).toBeNull();
    expect(voce(i, "Rientro").motivo).toMatch(/non rientra/);
  });

  it("un TIR senza cambio di segno e' non calcolabile e non 0%", () => {
    // Crollo del valore e canone insufficiente: tutti i flussi sono uscite.
    const i = prova(caso({ [SEZIONE.gestione]: { canone_mensile: 100 } }), {
      rivalutazione_immobile: -0.2,
    });
    expect(proiezioneCashFlow(i.operazione, i.analisi).tir).toBeNull();
    expect(voce(i, "TIR")).toMatchObject({ valore: null, motivo: "non calcolabile" });
  });

  it("se il mutuo copre tutto, i rapporti sul capitale proprio non esistono", () => {
    const i = prova(caso({ [SEZIONE.finanziamento]: { ...MUTUO, importo: 250_000 } }));
    for (const nome of ["Cash on cash", "Rientro", "TIR", "Multiplo"]) {
      expect(voce(i, nome).motivo, nome).toMatch(/il mutuo copre tutto/);
    }
  });
});

describe("cio' che il motore calcola lo stesso, e va detto", () => {
  it("un'indicizzazione con la cedolare alza la proiezione, quindi si avvisa", () => {
    const fermo = prova();
    const mosso = prova(caso(), { indicizzazione_canone: 0.02 });
    expect(voce(mosso, "VAN").valore).toBeGreaterThan(voce(fermo, "VAN").valore!);
    expect(avvisiIndicatori(fermo)).toEqual([]);
    expect(avvisiIndicatori(mosso)[0]).toMatch(/cedolare secca, che esclude.*2,0%/);
    const irpef = caso({ [SEZIONE.gestione]: { ...GESTIONE, regime: "irpef_ordinario" } });
    expect(avvisiIndicatori(prova(irpef, { indicizzazione_canone: 0.02 }))).toEqual([]);
  });

  it("canone e abitazione principale insieme si segnalano", () => {
    expect(avvisiIndicatori(prova(caso(), { abitazione_principale: true }))[0]).toMatch(/non stanno insieme/);
  });

  it("il cap rate dichiara di contenere le spese del mutuo, perche' il mutuo lo sposta", () => {
    const senza = prova(caso({ [SEZIONE.finanziamento]: { importo: 0 } }));
    expect(voce(senza, "Cap rate").valore).not.toBe(voce(prova(), "Cap rate").valore);
    expect(voce(senza, "Cap rate").significato).toMatch(/spese iniziali del mutuo/);
  });

  it("senza esborso non c'e' un anno in cui la cassa lo ripaga", () => {
    const i = prova(caso({ [SEZIONE.finanziamento]: { ...MUTUO, importo: 250_000 } }));
    expect(proiezioneCashFlow(i.operazione, i.analisi).annoRientro).toBe(1);
    expect(proiezione(i).rientro).toMatch(/il mutuo copre tutto/);
    expect(proiezione(prova(caso(), { orizzonte_anni: 1 })).rientro).toBe("non entro un anno");
  });
});

describe("prezzo e scenari", () => {
  it("il prezzo massimo, rimesso nell'immobile, da' l'obiettivo", () => {
    const p = prezzoObiettivo(prova());
    const al = prova(caso({}, { prezzo: p.prezzo }));
    expect(voce(al, "Rendimento netto").valore).toBeCloseTo(p.obiettivo, 9);
    expect(p.scarto).toBeCloseTo(p.prezzo! - 180_000, 6);
  });

  it("al prezzo massimo l'obiettivo risulta raggiunto, qualunque sia il resto del calcolo", () => {
    for (const canone_mensile of [600, 650, 700, 750, 800, 850, 900]) {
      const p = prezzoObiettivo(prova(caso({ [SEZIONE.gestione]: { canone_mensile } })));
      const al = prova(caso({ [SEZIONE.gestione]: { canone_mensile } }, { prezzo: p.prezzo }));
      expect(righePrezzo(al).find((r) => r.variazione === 0)!.raggiunto).toBe(true);
      expect(righePrezzo(al).find((r) => r.variazione === 0.05)!.raggiunto).toBe(false);
    }
  });

  it("un prezzo massimo sotto il mutuo dichiarato lo dice", () => {
    const p = prezzoObiettivo(prova());
    expect(p.prezzo).toBeLessThan(MUTUO.importo);
    expect(p.avviso).toMatch(/più basso del mutuo/);
    expect(prezzoObiettivo(prova(caso({ [SEZIONE.finanziamento]: { ...MUTUO, importo: 20_000 } }))).avviso).toBe("");
  });

  it("se le ipotesi superano uno scenario, il nome dello scenario non inganna", () => {
    expect(treScenari(prova()).avviso).toBe("");
    const nero = treScenari(prova(caso(), { rivalutazione_immobile: -0.05 }));
    expect(nero.righe[0].patrimonioNetto).toBeGreaterThan(nero.righe[1].patrimonioNetto);
    expect(nero.avviso).toMatch(/pessimistico è migliore/);
    expect(treScenari(prova(caso(), { rivalutazione_immobile: 0.06 })).avviso).not.toBe("");
  });

  it("un obiettivo irraggiungibile non produce un prezzo", () => {
    const p = prezzoObiettivo(prova(caso({ [SEZIONE.gestione]: { canone_mensile: 100 } }), { rendimento_obiettivo: 0.3 }));
    expect(p.prezzo).toBeNull();
    expect(p.motivo).toMatch(/nessun prezzo raggiunge/);
  });

  it("la riga a variazione zero e lo scenario base sono l'operazione stessa", () => {
    const i = prova();
    const atteso = voce(i, "Flusso di cassa").valore;
    expect(righePrezzo(i).find((r) => r.variazione === 0)!.cashFlow).toBe(atteso);
    expect(treScenari(i).righe.find((s) => s.nome === "base")!.cashFlow).toBe(atteso);
  });

  it("gli scenari muovono il tasso solo se il mutuo non e' fisso", () => {
    const tassi = (tipo: string) =>
      new Set(treScenari(prova(caso({ [SEZIONE.finanziamento]: { ...MUTUO, tipo } }))).righe.map((s) => s.tassoAnnuo)).size;
    expect(tassi("fisso")).toBe(1);
    expect(tassi("variabile")).toBe(3);
  });
});

describe("il rischio", () => {
  it("parte dal flusso di cassa mostrato e ordina le leve per ampiezza", () => {
    const i = prova();
    const r = rischioDi(i, estrazioni)!;
    expect(r.sintesi.estrazioni).toBe(1000);
    expect(r.centro).toBeCloseTo(voce(i, "Flusso di cassa").valore!, 6);
    expect(cashFlowRiferimento(r.base)).toBe(r.centro);
    const ampiezze = r.voci.map((v) => v.ampiezza);
    expect(ampiezze).toEqual([...ampiezze].sort((a, b) => b - a));
    // A mano: il 20% della rata annua (circa 1.396) supera il 20% del canone netto (circa 1.264),
    // quindi la prima non e' piu' "Canone", che e' la prima nell'ordine del motore.
    expect(r.voci[0].variabile).toBe("Importo del mutuo");
  });

  it("senza mutuo le leve del mutuo non compaiono", () => {
    const r = rischioDi(prova(caso({ [SEZIONE.finanziamento]: { importo: 0 } })), estrazioni)!;
    expect(r.voci.map((v) => v.variabile).join()).not.toMatch(/mutuo/);
  });

  it("dichiara quando il tasso si muove e non dovrebbe, e quando sta fermo e non dovrebbe", () => {
    const avvisi = (tipo: string, vol_tasso: number, importo = 120_000) =>
      rischioDi(prova(caso({ [SEZIONE.finanziamento]: { ...MUTUO, tipo, importo } }), { vol_tasso }), estrazioni)!.avvisi.join();
    expect(avvisi("fisso", 0)).toBe("");
    expect(avvisi("fisso", 0.01)).toMatch(/lo fa variare lo stesso/);
    expect(avvisi("variabile", 0.01)).toBe("");
    expect(avvisi("variabile", 0)).toMatch(/lo tiene fermo/);
    expect(avvisi("variabile", 0, 0)).toBe("");
  });

  it("non si simula cio' che manca", () => {
    expect(rischioDi(prova(immobileFinto()), estrazioni)).toBeNull();
  });
});

describe("comprare o restare in affitto", () => {
  it("non esiste senza un canone alternativo", () => {
    expect(compraOAffitta(prova())).toBeNull();
  });

  it("conta i costi del proprietario, senza gestione e senza IMU per chi ci abita", () => {
    const immobile = caso({ [SEZIONE.gestione]: { ...GESTIONE, gestione_su_canone: 0.1 } });
    const i = prova(immobile, { canone_alternativo_mensile: 600 });
    const { conto } = valutaOperazione(i.operazione, i.analisi);
    expect(conto.gestione).toBeGreaterThan(0);
    const fuori = compraOAffitta(i)!;
    // Il condominio intero, non la quota che resta al proprietario quando affitta.
    const condominio = i.operazione.gestione.condominio_annuo;
    expect(condominio).toBeGreaterThan(conto.condominio);
    expect(fuori.costiProprietario).toBeCloseTo(
      conto.costiOperativi - conto.gestione - conto.condominio + condominio,
      9,
    );
    const dentro = compraOAffitta(prova(immobile, { canone_alternativo_mensile: 600, abitazione_principale: true }))!;
    expect(fuori.costiProprietario - dentro.costiProprietario).toBeCloseTo(conto.imu, 9);
    expect(dentro.differenza).toBeGreaterThan(fuori.differenza);
  });
});

describe("i costi di chi abita", () => {
  const con = (gestione: object, colonne = {}, abitazione_principale = true) =>
    prova(caso({ [SEZIONE.gestione]: { ...GESTIONE, ...gestione } }, colonne), {
      canone_alternativo_mensile: 600,
      abitazione_principale,
    });

  it("non dipendono dalla quota di condominio della locazione, e non c'e' niente da avvisare", () => {
    const base = compraOAffitta(con({}))!;
    expect(base.avvisi).toEqual([]);
    const intero = con({ quota_condominio_a_carico_proprietario: 1 });
    expect(compraOAffitta(intero)!.differenza).toBe(base.differenza);
  });

  it("i costi di vendita e la detrazione degli interessi arrivano dalle ipotesi dell'immobile", () => {
    const i = con({});
    const base = compraOAffitta(i)!;
    const con0 = compraOAffitta({ ...i, analisi: { ...i.analisi, costi_vendita: 0 } })!;
    expect(con0.patrimonioComprando).toBeGreaterThan(base.patrimonioComprando);
    const { acquirente } = i.operazione;
    const meta = compraOAffitta({
      ...i,
      operazione: { ...i.operazione, acquirente: { ...acquirente, quota: 0.5 } },
    })!;
    expect(meta.patrimonioAffittando).toBeGreaterThan(base.patrimonioAffittando);
  });

  it("su una casa di lusso la rendita serve anche a chi ci abita, perche' l'IMU e' dovuta", () => {
    // Venditore impresa: il costo non chiede la rendita, e resta la sola IMU a chiederla.
    const casa = (categoria: string) =>
      prova(
        caso({ [SEZIONE.regime]: { venditore_impresa: true } }, { categoria, rendita_catastale: 0 }),
        { canone_alternativo_mensile: 600, abitazione_principale: true },
      ).manca.possesso;
    expect(casa("A/1")).toEqual(["rendita catastale"]);
    expect(casa("A/2")).toEqual([]);
  });
});

describe("le verifiche", () => {
  it("sommate danno il numero delle altre aree, e quelle per affittare stanno a parte", () => {
    const immobile = caso({
      [SEZIONE.verifiche]: { v01: { stato: "fatto", note: "" }, v28: { stato: "da fare", note: "" } },
    });
    const v = verificheAperte(immobile);
    expect(v.perAffittare).toBe(1);
    expect(v.primaDellAcquisto + v.perAffittare).toBe(aperteImmobile(schedaImmobile(immobile)));
    expect(verificheAperte(caso()).primaDellAcquisto).toBe(v.primaDellAcquisto + 1);
  });
});
