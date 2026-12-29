// I dati di particella: chi puo' chiederli, che cosa succede senza chiave, e come si traducono le
// risposte del fornitore. Le risposte sono costruite sulla sua documentazione e non registrate da
// una chiamata vera, perche' una chiave non c'e' ancora: finche' non c'e', queste prove dicono che
// il codice regge cio' che la documentazione promette, non che la documentazione sia esatta.

import { beforeEach, describe, expect, it } from "vitest";

import type { SchedaParticella } from "../../src/condiviso/catasto";
import { rottaCerca, rottaScheda, type RecuperoRemoto } from "../../src/server/catasto";

import { chiama, popolaDueOrganizzazioni } from "./chiamate";

const CHIAVE = "zrn_chiave-di-prova";
const ADESSO = "2026-12-25T10:00:00.000Z";
const CERCA = "/api/organizzazioni/agenzia-a/catasto/particelle?comune=Prova&foglio=1&particella=2";
const DOMANDA = { comune: "Prova", foglio: "1", particella: "2" };

function finto(stato: number, corpo: unknown, intestazioni: Record<string, string> = {}) {
  const viste: { indirizzo: string; opzioni: RequestInit }[] = [];
  const recupera: RecuperoRemoto = async (indirizzo, opzioni) => {
    viste.push({ indirizzo, opzioni });
    return new Response(typeof corpo === "string" ? corpo : JSON.stringify(corpo), {
      status: stato,
      headers: intestazioni,
    });
  };
  return { viste, recupera };
}

const DETTAGLIO = {
  fid: 42,
  gml_id: "IT.AGE.PLA.X000_000100.2",
  label: "2",
  area_m2: 310.5,
  municipality: { code: "X000", name: "Prova", province: "XX", region: "Regione" },
  cadastral: { foglio: "1" },
  risk: { seismic_zone: 2, pga: 0.18, flood_level: null, landslide_level: "P2" },
  valuation: {
    zone: "B1",
    zone_description: "Centro",
    property_type: "Abitazioni civili",
    condition: "NORMALE",
    purchase: { min_eur_m2: 1200, max_eur_m2: 1700 },
    rental: { min_eur_m2: 4.2, max_eur_m2: 6 },
  },
  valuation_history: {
    semesters: [
      { semester: "2025_2", zone: "B1", purchase: { min: 1200, max: 1700, mid: 1450 }, rental: { min: 4, max: 6 } },
      { semester: "2025_1", purchase: { min: 1100, max: 1600, mid: 1350 }, rental: null },
    ],
  },
  meta: { licenses: [{ source: "Agenzia Entrate - OMI" }, "Agenzia delle Entrate, CC BY 4.0"] },
};

describe("chi puo' chiedere i dati di particella", () => {
  beforeEach(popolaDueOrganizzazioni);

  it("senza identita' no", async () => {
    expect((await chiama("GET", CERCA, null)).status).toBe(401);
  });
  it("chi e' di un'altra organizzazione non la vede nemmeno", async () => {
    expect((await chiama("GET", CERCA, "capo@b.invalid")).status).toBe(404);
  });
  it("un lettore no, perche' ogni richiesta consuma la quota di tutti", async () => {
    expect((await chiama("GET", CERCA, "ospite@a.invalid")).status).toBe(403);
    const scheda = "/api/organizzazioni/agenzia-a/catasto/particelle/42";
    expect((await chiama("GET", scheda, "ospite@a.invalid")).status).toBe(403);
  });
  it("un membro si', e senza la chiave gli si dice che il servizio non e' attivo", async () => {
    const r = await chiama("GET", CERCA, "socio@a.invalid");
    expect(r.status).toBe(503);
    expect(((await r.json()) as { errore: string }).errore).toContain("manca la chiave");
  });
});

describe("la richiesta al fornitore", () => {
  it("porta la chiave nell'intestazione e non nell'indirizzo, e non segue rimandi", async () => {
    const { viste, recupera } = finto(200, { data: [] });
    await rottaCerca(CHIAVE, { ...DOMANDA, comune: "Prova & altro" }, recupera);
    expect(viste).toHaveLength(1);
    const indirizzo = new URL(viste[0].indirizzo);
    expect(indirizzo.origin).toBe("https://api.zornade.com");
    expect(indirizzo.searchParams.get("comune")).toBe("Prova & altro");
    expect(viste[0].indirizzo).not.toContain(CHIAVE);
    expect(new Headers(viste[0].opzioni.headers).get("x-api-key")).toBe(CHIAVE);
    expect(viste[0].opzioni.redirect).toBe("manual");
  });

  it("una richiesta mal formata non parte nemmeno", async () => {
    const { viste, recupera } = finto(200, { data: [] });
    expect((await rottaCerca(CHIAVE, { comune: "", foglio: "x y", particella: "" }, recupera)).status).toBe(400);
    expect((await rottaScheda(CHIAVE, "../admin", ADESSO, recupera)).status).toBe(400);
    expect(viste).toHaveLength(0);
  });
});

describe("la traduzione delle risposte", () => {
  it("la scheda tiene rischio, valori, andamento in ordine e fonti", async () => {
    const { recupera } = finto(200, DETTAGLIO);
    const r = await rottaScheda(CHIAVE, "42", ADESSO, recupera);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({
      particella: {
        fid: "42", riferimento: "IT.AGE.PLA.X000_000100.2", comune: "Prova", provincia: "XX",
        foglio: "1", particella: "2", superficie_mq: 310.5,
      },
      rischio: { sismica: 2, alluvione: null, frana: "P2" },
      valori: {
        zona: "B1", descrizione: "Centro", tipologia: "Abitazioni civili", stato: "NORMALE",
        acquisto: { minimo: 1200, massimo: 1700 }, affitto: { minimo: 4.2, massimo: 6 },
      },
      andamento: [
        { semestre: "2025_1", zona: "", acquisto: 1350, affitto: null },
        { semestre: "2025_2", zona: "B1", acquisto: 1450, affitto: 5 },
      ],
      fonti: ["Agenzia Entrate - OMI", "Agenzia delle Entrate, CC BY 4.0"],
      letta_il: ADESSO,
    });
  });

  it("di piu' voci si tiene il rischio peggiore e la quotazione delle case", async () => {
    const { recupera } = finto(200, {
      ...DETTAGLIO,
      risk: [
        { seismic_zone: "3", flood_level: "LPH", landslide_level: "P1" },
        { seismic_zone: "Zona 2B", flood_level: "hph", landslide_level: "P3" },
      ],
      valuation: [
        { property_type: "Box", purchase: { min_eur_m2: 600, max_eur_m2: 900 } },
        { property_type: "Abitazioni di tipo economico", purchase: { min_eur_m2: 900, max_eur_m2: 1200 } },
        DETTAGLIO.valuation,
      ],
    });
    const scheda = (await (await rottaScheda(CHIAVE, "42", ADESSO, recupera)).json()) as SchedaParticella;
    expect(scheda.rischio).toEqual({ sismica: 2, alluvione: "HPH", frana: "P3" });
    expect(scheda.valori?.tipologia).toBe("Abitazioni civili");
  });

  it("una villa accanto a un box si confronta con le ville", async () => {
    const { recupera } = finto(200, {
      ...DETTAGLIO,
      valuation: [{ property_type: "Box" }, { property_type: "Ville e Villini" }],
    });
    const scheda = (await (await rottaScheda(CHIAVE, "42", ADESSO, recupera)).json()) as SchedaParticella;
    expect(scheda.valori?.tipologia).toBe("Ville e Villini");
  });

  it("legge le stesse forme del client Python: numeri come testo, campi in basic, serie senza involucro", async () => {
    const { recupera } = finto(200, {
      data: {
        basic: { label: "2", area_m2: "310.5", municipality: { name: "Prova", province: "XX" } },
        cadastral: { foglio: "1", cadastral_reference: "X000_0001.2" },
        valuation: { property_type: "Abitazioni civili", purchase: { min_eur_m2: "1200", max_eur_m2: " " } },
        valuation_history: [{ semester: "2025-1", zone: "B1", purchase: { min: "1100", max: "1500" } }],
      },
    });
    const scheda = (await (await rottaScheda(CHIAVE, "42", ADESSO, recupera)).json()) as SchedaParticella;
    expect(scheda.particella).toEqual({
      fid: "42", riferimento: "X000_0001.2", comune: "Prova", provincia: "XX", foglio: "1", particella: "2",
      superficie_mq: 310.5,
    });
    expect(scheda.valori?.acquisto).toBeNull();
    expect(scheda.andamento).toEqual([{ semestre: "2025-1", zona: "B1", acquisto: 1300, affitto: null }]);
  });

  it("una classe sconosciuta non nasconde quella che ferma la proposta, e non sparisce dietro una minore", async () => {
    const classi = async (...risk: unknown[]) => {
      const { recupera } = finto(200, { ...DETTAGLIO, risk });
      const s = (await (await rottaScheda(CHIAVE, "42", ADESSO, recupera)).json()) as SchedaParticella;
      return [s.rischio?.alluvione, s.rischio?.frana];
    };
    const ignota = { flood_level: "N.D.", landslide_level: "N.D." };
    expect(await classi(ignota, { flood_level: "HPH", landslide_level: "P3" })).toEqual(["HPH", "P3"]);
    expect(await classi({ flood_level: "LPH", landslide_level: "P1" }, ignota)).toEqual(["N.D.", "N.D."]);
  });

  it("un blocco vuoto e una quotazione a zero valgono come mancanti", async () => {
    const { recupera } = finto(200, {
      ...DETTAGLIO,
      risk: [{}],
      valuation: { property_type: "Abitazioni civili", purchase: { min_eur_m2: 0, max_eur_m2: 0 } },
      valuation_history: [{ semester: "2025_1", purchase: { min: 0, max: 1500 } }],
    });
    const scheda = (await (await rottaScheda(CHIAVE, "42", ADESSO, recupera)).json()) as SchedaParticella;
    expect(scheda.rischio).toBeNull();
    expect(scheda.valori?.acquisto).toBeNull();
    expect(scheda.andamento[0].acquisto).toBeNull();
  });

  it("i semestri scritti 1/2025 si ordinano nel tempo, e la scheda dentro un elenco si legge", async () => {
    const semestri = ["1/2025", "2/2024", "1/2024"].map((semester) => ({ semester, purchase: { mid: 1000 } }));
    const { recupera } = finto(200, { data: [{ ...DETTAGLIO, valuation_history: semestri }] });
    const scheda = (await (await rottaScheda(CHIAVE, "42", ADESSO, recupera)).json()) as SchedaParticella;
    expect(scheda.particella.comune).toBe("Prova");
    expect(scheda.andamento.map((s) => s.semestre)).toEqual(["2024-1", "2024-2", "2025-1"]);
  });

  it("l'elenco della ricerca si trova anche un livello sotto", async () => {
    const { recupera } = finto(200, { data: { parcels: [{ fid: 7, label: "2" }] } });
    const { particelle } = (await (await rottaCerca(CHIAVE, DOMANDA, recupera)).json()) as { particelle: { fid: string }[] };
    expect(particelle.map((p) => p.fid)).toEqual(["7"]);
  });

  it("i blocchi assenti restano assenti e non diventano zeri", async () => {
    const { recupera } = finto(200, { fid: 42, label: "2", risk: null, valuation: [] });
    const scheda = (await (await rottaScheda(CHIAVE, "42", ADESSO, recupera)).json()) as Record<string, unknown>;
    expect(scheda.rischio).toBeNull();
    expect(scheda.valori).toBeNull();
    expect(scheda.andamento).toEqual([]);
  });

  it("una forma inattesa si dichiara invece di sembrare un elenco vuoto", async () => {
    const { recupera } = finto(200, { qualcosa: 1 });
    expect((await rottaCerca(CHIAVE, DOMANDA, recupera)).status).toBe(502);
  });

  it.each([
    [401, 502], [403, 502], [404, 404], [429, 429], [503, 503], [500, 502], [302, 502],
  ])("un %i del fornitore diventa %i", async (loro, nostro) => {
    const { recupera } = finto(loro, { message: `dettaglio ${CHIAVE}` });
    const r = await rottaCerca(CHIAVE, DOMANDA, recupera);
    expect(r.status).toBe(nostro);
    expect(await r.text()).not.toContain(CHIAVE);
  });

  it("la rete che manca e il testo che non e' JSON hanno una risposta loro", async () => {
    const assente: RecuperoRemoto = async () => { throw new TypeError("rete"); };
    expect((await rottaCerca(CHIAVE, DOMANDA, assente)).status).toBe(503);
    expect((await rottaCerca(CHIAVE, DOMANDA, finto(200, "<html>").recupera)).status).toBe(502);
  });
});
