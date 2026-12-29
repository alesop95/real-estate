// Le prove del documento di scambio, cioe' di cio' che entra e di cio' che esce.

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { immobileNuovo, MASSIMO_IPOTESI, type Immobile } from "../src/condiviso/immobile";
import { leggiGestione, leggiRegime } from "../src/condiviso/ipotesi";
import {
  daInviare,
  documentoDa,
  erroreDimensione,
  FORMATO,
  leggiDocumento,
  MASSIMO_DOCUMENTO,
  MASSIMO_VOCI,
  nomeFile,
  pianifica,
  VERSIONE,
  type VoceLetta,
} from "../src/condiviso/scambio";

const ADESSO = new Date("2026-12-25T09:30:00.000Z");

function immobile(parziale: Partial<Immobile> = {}): Immobile {
  return {
    ...immobileNuovo(),
    id: "i1",
    organizzazione: "o1",
    titolo: "Trilocale",
    prezzo: 180_000,
    creato_il: "2026-09-14T10:00:00.000Z",
    aggiornato_il: "2026-09-14T10:00:00.000Z",
    ...parziale,
  };
}

/** La forma esatta che scrive `documento_da_registro`, con i soli campi che il registro conosce. */
const DAL_REGISTRO = {
  formato: "valutazione-immobili",
  versione: 1,
  esportato_il: "2026-12-25T09:30:00+00:00",
  immobili: [
    {
      titolo: "Trilocale via delle prove 1",
      comune: "Prova",
      indirizzo: "via delle prove 1",
      prezzo: 150000,
      superficie_mq: 80,
      categoria: "A/3",
      rendita_catastale: 500,
      stato: "da valutare",
      ipotesi: {
        regime_acquisto: { nuova_costruzione: false, prima_casa: false },
        gestione: { canone_mensile: 600, aliquota_imu: 0.0106 },
        registro: { id: "house_1", data: "2026-12-01" },
      },
    },
  ],
};

function voci(documento: unknown): VoceLetta[] {
  const letto = leggiDocumento(JSON.stringify(documento));
  if (letto.errore !== null) throw new Error(letto.errore);
  return letto.voci;
}

const conImmobili = (...immobili: unknown[]) => ({ formato: FORMATO, versione: VERSIONE, immobili });

describe("il formato e' quello di ponte.py", () => {
  it("nome e versione coincidono con il sorgente Python", () => {
    const ponte = readFileSync(new URL("../../src/immobiliare/ponte.py", import.meta.url), "utf-8");
    expect(ponte).toContain(`FORMATO = "${FORMATO}"`);
    expect(ponte).toMatch(new RegExp(`^VERSIONE = ${VERSIONE}\\r?$`, "m"));
  });

  it("un documento del registro si legge, e le aree ne capiscono le ipotesi", () => {
    const [voce] = voci(DAL_REGISTRO);
    expect(voce.errori).toEqual([]);
    expect(voce.id).toBeNull();
    expect(voce.registro).toBe("house_1");
    expect(voce.valore).toEqual(DAL_REGISTRO.immobili[0]);
    expect(leggiRegime(voce.valore!.ipotesi).prima_casa).toBe(false);
    expect(leggiGestione(voce.valore!.ipotesi).canone_mensile).toBe(600);
  });
});

describe("l'esportazione", () => {
  it("porta identificativo, campi e ipotesi per intero, e non l'organizzazione", () => {
    const ipotesi = { gestione: { canone_mensile: 700 }, chiave_futura: { a: 1 } };
    const d = documentoDa([immobile({ ipotesi })], ADESSO);
    expect(d.formato).toBe("valutazione-immobili");
    expect(d.versione).toBe(1);
    expect(d.esportato_il).toBe("2026-12-25T09:30:00.000Z");
    expect(d.immobili).toEqual([{ ...immobileNuovo(), id: "i1", titolo: "Trilocale", prezzo: 180_000, ipotesi }]);
    expect(nomeFile(ADESSO)).toBe("valutazione-immobili-2026-12-25.json");
  });

  it("cio' che esce rientra identico", () => {
    const originale = immobile({ ipotesi: { verifiche: { v01: { stato: "fatto", note: "ok" } } } });
    const [voce] = voci(documentoDa([originale], ADESSO));
    const { id, organizzazione: _o, creato_il: _c, aggiornato_il: _a, ...inviato } = originale;
    expect(voce.id).toBe(id);
    expect(voce.valore).toEqual(inviato);
  });
});

describe("la lettura di un file", () => {
  it.each([
    ["testo qualunque", "non json", /non è JSON/],
    ["un elenco nudo", "[]", /non è un'esportazione/],
    ["null", "null", /non è un'esportazione/],
    ["un altro formato", '{"formato":"altro","versione":1,"immobili":[]}', /non è un'esportazione/],
    ["una versione futura", '{"formato":"valutazione-immobili","versione":2,"immobili":[]}', /versione 2/],
    ["nessuna versione", '{"formato":"valutazione-immobili","immobili":[]}', /versione assente/],
    ["nessun elenco", '{"formato":"valutazione-immobili","versione":1}', /manca l'elenco/],
  ])("rifiuta %s dicendo perche'", (_nome, testo, atteso) => {
    expect(leggiDocumento(testo).errore).toMatch(atteso);
  });

  it("rifiuta un file troppo grande senza interpretarlo", () => {
    expect(erroreDimensione(MASSIMO_DOCUMENTO)).toBeNull();
    expect(leggiDocumento(" ".repeat(MASSIMO_DOCUMENTO + 1)).errore).toMatch(/supera 5 milioni/);
  });

  it("rifiuta un file leggero ma con troppe voci, che la pagina non saprebbe mostrare", () => {
    const tante = (n: number) => leggiDocumento(JSON.stringify(conImmobili(...Array(n).fill({ titolo: "x" }))));
    expect(tante(MASSIMO_VOCI).errore).toBeNull();
    expect(tante(MASSIMO_VOCI + 1).errore).toMatch(/troppe voci/);
  });

  it("una versione assurda non riempie il messaggio", () => {
    const testo = JSON.stringify({ formato: FORMATO, versione: "x".repeat(100_000), immobili: [] });
    expect(leggiDocumento(testo).errore!.length).toBeLessThan(200);
  });

  it("accetta il segno di ordine dei byte in testa", () => {
    expect(leggiDocumento(`\uFEFF${JSON.stringify(DAL_REGISTRO)}`).errore).toBeNull();
  });

  it("una voce sbagliata riporta tutti i suoi errori e non ferma le altre", () => {
    const lette = voci(conImmobili({ prezzo: "molto", stato: "boh" }, 3, { titolo: "Buono" }));
    expect(lette[0].titolo).toBe("voce 1 del file");
    expect(lette[0].valore).toBeUndefined();
    expect(lette[0].errori).toHaveLength(3);
    expect(lette[1].errori).toEqual(["il corpo non è un oggetto"]);
    expect(lette[2].valore?.titolo).toBe("Buono");
  });

  it("i campi che non conosce non passano", () => {
    const [voce] = voci(conImmobili({ titolo: "x", organizzazione: "altra", creato_il: "ieri", contatto: "persona" }));
    expect(Object.keys(voce.valore!).sort()).toEqual(Object.keys(immobileNuovo()).sort());
  });
});

describe("che cosa e' gia' presente", () => {
  it("riconosce la stessa riga del registro anche se il titolo e' cambiato", () => {
    const esistente = immobile({ id: "server-9", titolo: "Rinominato", ipotesi: { registro: { id: "house_1" } } });
    const piano = pianifica(voci(DAL_REGISTRO), [esistente]);
    expect(piano.nuove).toEqual([]);
    expect(piano.presenti[0].motivo).toContain("Rinominato");
  });

  it("riconosce lo stesso immobile riesportato da qui", () => {
    const esistente = immobile();
    expect(pianifica(voci(documentoDa([esistente], ADESSO)), [esistente]).presenti).toHaveLength(1);
  });

  it("di due voci con lo stesso registro nel file vale la prima", () => {
    const [a] = DAL_REGISTRO.immobili;
    const piano = pianifica(voci(conImmobili(a, { ...a, titolo: "Copia" })), []);
    expect(piano.nuove.map((v) => v.posizione)).toEqual([1]);
    expect(piano.presenti[0].voce.titolo).toBe("Copia");
    expect(piano.presenti[0].motivo).toMatch(/vale la prima/);
  });

  it("una prima voce non valida non occupa il posto della seconda", () => {
    const [a] = DAL_REGISTRO.immobili;
    const piano = pianifica(voci(conImmobili({ ...a, prezzo: -1 }, a)), []);
    expect(piano.nonValide.map((v) => v.posizione)).toEqual([1]);
    expect(piano.nuove.map((v) => v.posizione)).toEqual([2]);
  });

  it("riconosce la stessa casa passando da un'organizzazione all'altra, nei due versi", () => {
    const [daA] = voci(documentoDa([immobile({ id: "a1" })], ADESSO));
    const inB = immobile({ ...daInviare(daA), id: "b1" });
    expect(pianifica([daA], [inB]).nuove).toEqual([]);
    // Il ritorno: B esporta con il proprio id, e in A la casa c'e' gia' con quello originale.
    const [daB] = voci(documentoDa([inB], ADESSO));
    expect(pianifica([daB], [immobile({ id: "a1" })]).nuove).toEqual([]);
    // E una terza organizzazione riconosce sia il file di A sia quello di B.
    const inC = immobile({ ...daInviare(daB), id: "c1" });
    expect(pianifica([daA], [inC]).nuove).toEqual([]);
    expect(pianifica([daB], [inC]).nuove).toEqual([]);
    expect(pianifica([daA, daB], []).nuove).toHaveLength(1);
  });

  it("l'origine si aggiunge conservando il resto, e solo se ci sta e se serve", () => {
    const ipotesi = { gestione: { canone_mensile: 700 } };
    const [voce] = voci(conImmobili({ id: "a1", titolo: "x", ipotesi }));
    expect(daInviare(voce)).toEqual({ ...voce.valore, ipotesi: { ...ipotesi, origine: { id: "a1" } } });
    const [registro] = voci(DAL_REGISTRO);
    expect(daInviare(registro)).toEqual(registro.valore);
    // Un documento gia' al limite si importa com'e': perderlo costa piu' di non riconoscerlo.
    const pieno = { note: "x".repeat(MASSIMO_IPOTESI - '{"note":""}'.length) };
    const [alLimite] = voci(conImmobili({ id: "a1", titolo: "x", ipotesi: pieno }));
    expect(alLimite.errori).toEqual([]);
    expect(daInviare(alLimite)).toEqual(alLimite.valore);
  });

  it("due voci uguali senza identificativo restano due, e un registro vuoto non identifica", () => {
    const vuoto = { titolo: "x", ipotesi: { registro: { id: "" } } };
    expect(pianifica(voci(conImmobili(vuoto, vuoto)), []).nuove).toHaveLength(2);
  });
});
