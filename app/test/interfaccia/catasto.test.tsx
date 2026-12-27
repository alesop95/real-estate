// @vitest-environment jsdom
//
// I dati di particella nell'area immobile: che cosa dicono a chi compra, che finiscano nel
// documento dell'immobile senza toccare il resto, e che la schermata regga i casi in cui il
// servizio non c'e', non trova o risponde fuori ordine.

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { leggiRicerca, leggiSchedaCatasto, type SchedaParticella } from "../../src/condiviso/catasto";
import { SEZIONE } from "../../src/condiviso/ipotesi";
import type { FonteCatasto } from "../../src/interfaccia/sezione";
import { avvisiCatasto, posizionePrezzo, variazioneValori } from "../../src/sezioni/immobile/catasto-modello";
import { SezioneImmobile } from "../../src/sezioni/immobile/sezione";

import { immobileFinto, salvataggioFinto } from "./finti";

afterEach(cleanup);

const PARTICELLA = {
  fid: "42", riferimento: "X000", comune: "Prova", provincia: "XX", foglio: "1", particella: "2",
  superficie_mq: 310,
};

function scheda(parziale: Partial<SchedaParticella> = {}): SchedaParticella {
  return {
    particella: PARTICELLA,
    rischio: { sismica: 2, alluvione: "HPH", frana: null },
    valori: {
      zona: "B1", descrizione: "Centro", tipologia: "Abitazioni civili", stato: "NORMALE",
      acquisto: { minimo: 1200, massimo: 1700 }, affitto: { minimo: 4, massimo: 6 },
    },
    andamento: [
      { semestre: "2024_1", zona: "B1", acquisto: 1400, affitto: 5 },
      { semestre: "2025_2", zona: "B1", acquisto: 1470, affitto: 5 },
    ],
    fonti: ["Agenzia Entrate - OMI"],
    letta_il: "2026-12-25T10:00:00.000Z",
    ...parziale,
  };
}

function fonteFinta(parziale: Partial<FonteCatasto> = {}): FonteCatasto {
  return { cerca: vi.fn(async () => [PARTICELLA]), leggi: vi.fn(async () => scheda()), ...parziale };
}

describe("che cosa dicono i dati", () => {
  it("il prezzo si colloca rispetto alla zona, estremi compresi", () => {
    const zona = { minimo: 1200, massimo: 1700 };
    expect(posizionePrezzo(1199, zona)).toContain("sotto");
    expect(posizionePrezzo(1200, zona)).toContain("dentro");
    expect(posizionePrezzo(1700, zona)).toContain("dentro");
    expect(posizionePrezzo(1701, zona)).toContain("sopra");
  });
  it("la variazione salta i semestri senza valore, e con uno solo non esiste", () => {
    expect(variazioneValori(scheda())?.quota).toBeCloseTo(0.05, 12);
    expect(variazioneValori(scheda({ andamento: [{ semestre: "2025_2", zona: "B1", acquisto: 1470, affitto: null }] }))).toBeNull();
  });
  it("la variazione non confronta due zone diverse", () => {
    const { andamento } = scheda();
    const prima = { semestre: "2023_2", zona: "B2", acquisto: 900, affitto: 4 };
    expect(variazioneValori(scheda({ andamento: [prima, ...andamento] }))?.quota).toBeCloseTo(0.05, 12);
    expect(variazioneValori(scheda({ andamento: [prima, andamento[1]] }))).toBeNull();
  });
  it("il semestre si legge in tutte le forme in cui puo' arrivare", () => {
    for (const semestre of ["2024_1", "2024-1", "2024S1", "20241"]) {
      const [primo, ultimo] = scheda().andamento;
      const da = variazioneValori(scheda({ andamento: [{ ...primo, semestre }, ultimo] }))?.da;
      expect(da).toBe("1o semestre 2024");
    }
  });
  it("la zona sismica che manca si dice", () => {
    const senza = scheda({ rischio: { sismica: null, alluvione: "LPH", frana: "P1" } });
    expect(avvisiCatasto(senza).join(" ")).toContain("Manca la zona sismica");
  });
  it("cio' che non e' mappato si dichiara, e non si legge come assenza di rischio", () => {
    expect(avvisiCatasto(scheda()).join(" ")).toMatch(/alluvione alta.*frana la particella non risulta/);
    expect(avvisiCatasto(scheda({ rischio: null })).join(" ")).toContain("non vuol dire");
  });
  it("un foglio con lo zero iniziale resta com'e'", () => {
    expect(leggiRicerca({ comune: " Prova ", foglio: "012", particella: "3/a" })).toEqual({
      ricerca: { comune: "Prova", foglio: "012", particella: "3/a" }, errori: [],
    });
  });
  it("una scheda salvata malformata vale come assente", () => {
    expect(leggiSchedaCatasto(scheda())).not.toBeNull();
    for (const guasta of [null, [], {}, { particella: {} }, { ...scheda(), andamento: [null] }, { ...scheda(), rischio: 3 }]) {
      expect(leggiSchedaCatasto(guasta)).toBeNull();
    }
  });
});

describe("il pannello", () => {
  const compila = (foglio: string, particella: string) => {
    fireEvent.change(screen.getByLabelText(/^Foglio/), { target: { value: foglio } });
    fireEvent.change(screen.getByLabelText(/^Particella/), { target: { value: particella } });
    fireEvent.click(screen.getByRole("button", { name: "Cerca particella" }));
  };

  it("cerca, sceglie e salva con l'immobile, conservando le altre aree", async () => {
    const altrui = { canone_mensile: 650 };
    const base = immobileFinto({ ipotesi: { [SEZIONE.gestione]: altrui } });
    const { inviati, salva } = salvataggioFinto(base);
    render(<SezioneImmobile immobile={base} ruolo="membro" salva={salva} rimuovi={null} catasto={fonteFinta()} />);
    compila("1", "2");
    fireEvent.click(await screen.findByRole("button", { name: /foglio 1, particella 2/ }));
    const attribuzione = await screen.findByRole("link", { name: "Dati elaborati da Zornade" });
    expect(attribuzione.getAttribute("href")).toBe("https://zornade.com");
    fireEvent.click(screen.getByRole("button", { name: "Salva" }));
    await waitFor(() => expect(inviati.length).toBe(1));
    expect(inviati[0].ipotesi[SEZIONE.catasto]).toEqual(scheda());
    expect(inviati[0].ipotesi[SEZIONE.gestione]).toEqual(altrui);
  });

  it("chi non ha cercato nulla non salva una chiave vuota", async () => {
    const base = immobileFinto();
    const { inviati, salva } = salvataggioFinto(base);
    render(<SezioneImmobile immobile={base} ruolo="membro" salva={salva} rimuovi={null} catasto={fonteFinta()} />);
    fireEvent.change(screen.getByLabelText(/^Titolo/), { target: { value: "Altro" } });
    fireEvent.click(screen.getByRole("button", { name: "Salva" }));
    await waitFor(() => expect(inviati.length).toBe(1));
    expect(SEZIONE.catasto in inviati[0].ipotesi).toBe(false);
  });

  it("una ricerca incompleta non parte, e un rifiuto del servizio si legge", async () => {
    const cerca = vi.fn(async () => { throw new Error("manca la chiave del servizio"); });
    const base = immobileFinto();
    const { salva } = salvataggioFinto(base);
    render(<SezioneImmobile immobile={base} ruolo="membro" salva={salva} rimuovi={null} catasto={fonteFinta({ cerca })} />);
    compila("", "2");
    expect(cerca).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain("foglio");
    compila("1", "2");
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("manca la chiave"));
  });

  it("un lettore vede i dati salvati e non puo' chiederne", () => {
    const base = immobileFinto({ ipotesi: { [SEZIONE.catasto]: scheda() } });
    const { salva } = salvataggioFinto(base);
    render(<SezioneImmobile immobile={base} ruolo="lettore" salva={salva} rimuovi={null} catasto={fonteFinta()} />);
    expect(screen.getByText(/sopra i valori di zona/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Cerca particella" })).toBeNull();
  });
});
