// @vitest-environment jsdom
//
// Le prove della schermata della messa a reddito: che cosa si vede senza dati, che il pulsante di
// una riga cambi la bozza e si salvi, e che un lettore veda tutto senza poter toccare niente.

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Immobile } from "../../src/condiviso/immobile";
import { SEZIONE } from "../../src/condiviso/ipotesi";
import type { Ruolo } from "../../src/condiviso/ruoli";
import { SezioneReddito } from "../../src/sezioni/reddito/sezione";

import { immobileFinto, salvataggioFinto } from "./finti";

afterEach(cleanup);

const VERIFICHE = { v01: { stato: "fatto", note: "visura del 2 settembre" } };

function affittato(gestione: object = {}, colonne: Partial<Immobile> = {}) {
  return immobileFinto({
    ...colonne,
    ipotesi: {
      [SEZIONE.gestione]: { canone_mensile: 800, ...gestione },
      [SEZIONE.finanziamento]: { importo: 120_000 },
      [SEZIONE.analisi]: { orizzonte_anni: 12 },
      [SEZIONE.verifiche]: VERIFICHE,
    },
  });
}

function apri(immobile: Immobile | null, ruolo: Ruolo = "membro") {
  const { inviati, salva } = salvataggioFinto(immobile);
  render(<SezioneReddito immobile={immobile} ruolo={ruolo} salva={salva} rimuovi={null} />);
  return inviati;
}

const confronto = () => screen.getByRole("table", { name: /in ordine di utile netto/ });
const rigaDi = (nome: RegExp) => within(confronto()).getByRole("row", { name: nome });

describe("l'area della messa a reddito", () => {
  it("senza un immobile aperto dice cosa fare", () => {
    apri(null);
    expect(screen.getByText(/Scegli un immobile dall'elenco/)).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("su un immobile vuoto nomina cio' che manca e non mostra numeri", () => {
    apri(immobileFinto({ prezzo: 0, rendita_catastale: 0 }));
    expect(screen.getByText(/manca il prezzo e la rendita catastale/)).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
    expect(document.body.textContent).not.toMatch(/NaN|Infinity|∞/);
  });

  it("senza canone spiega il motivo e non mostra i costi come una perdita", () => {
    apri(immobileFinto());
    expect(within(confronto()).getAllByText(/non confrontabile/)).toHaveLength(6);
    expect(confronto().textContent).not.toContain("€");
    expect(screen.queryByRole("table", { name: /Conto economico/ })).toBeNull();
  });

  it("mostra graduatoria, conto economico e canone presunto", () => {
    apri(affittato());
    expect(rigaDi(/^Cedolare secca, canone libero/).className).toBe("scelta");
    expect(rigaDi(/^Cedolare secca, canone concordato/).textContent).toContain("canone presunto");
    expect(rigaDi(/^Locazione breve, prima unità/).textContent).toContain(
      "ricavi da locazione breve non dichiarati",
    );
    const conto = screen.getByRole("table", { name: /Conto economico annuo: Cedolare secca, canone libero/ });
    expect(within(conto).getByRole("row", { name: /^IMU/ }).textContent).toContain("rendita in Immobile");
    expect(within(conto).getByRole("row", { name: /^Rate del mutuo/ }).textContent).toContain("Finanziamento");
    expect(within(conto).getByText("Cash flow dopo la rata")).toBeTruthy();
  });

  it("il pulsante di una riga sceglie il regime, e salvando le altre sezioni restano", async () => {
    const inviati = apri(affittato());
    fireEvent.change(screen.getByLabelText("Canone mensile, contratto a canone concordato"), {
      target: { value: "650" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Usa questo regime: Cedolare secca, canone concordato" }));
    expect(rigaDi(/^Cedolare secca, canone concordato/).className).toBe("scelta");
    expect(screen.getByLabelText("Regime scelto")).toHaveProperty("value", "cedolare_concordato");

    fireEvent.click(screen.getByRole("button", { name: "Salva" }));
    await waitFor(() => expect(inviati).toHaveLength(1));
    const { ipotesi } = inviati[0];
    expect(ipotesi[SEZIONE.gestione]).toMatchObject({
      regime: "cedolare_concordato",
      canone_mensile: 650,
      canone_libero_mensile: 800,
    });
    expect(ipotesi[SEZIONE.analisi]).toMatchObject({ canone_concordato_mensile: 650, orizzonte_anni: 12 });
    expect(ipotesi[SEZIONE.verifiche]).toEqual(VERIFICHE);
    expect(ipotesi[SEZIONE.finanziamento]).toEqual({ importo: 120_000 });
  });

  it("un valore impossibile non arriva ai numeri", () => {
    apri(affittato());
    const campo = screen.getByLabelText("Canone mensile, contratto a canone libero") as HTMLInputElement;
    fireEvent.change(campo, { target: { value: "-300" } });
    expect(campo.value).toBe("0");
    expect(within(confronto()).getAllByText(/non confrontabile/)).toHaveLength(6);
    fireEvent.change(screen.getByLabelText("Mesi di sfitto all'anno"), { target: { value: "99" } });
    expect((screen.getByLabelText("Mesi di sfitto all'anno") as HTMLInputElement).value).toBe("12");
  });

  it("la percentuale mostra 0,86 e conserva 0,0086", async () => {
    const inviati = apri(affittato());
    const campo = screen.getByLabelText("Aliquota IMU") as HTMLInputElement;
    expect(campo.value).toBe("0,86");
    fireEvent.change(campo, { target: { value: "1.06" } });
    fireEvent.click(screen.getByRole("button", { name: "Salva" }));
    await waitFor(() => expect(inviati).toHaveLength(1));
    const { aliquota_imu } = inviati[0].ipotesi[SEZIONE.gestione] as Record<string, number>;
    expect(aliquota_imu).toBeCloseTo(0.0106, 12);
  });

  it("una percentuale illeggibile spegne i numeri invece di usarne altri, e non si salva", () => {
    const inviati = apri(affittato());
    const campo = screen.getByLabelText("Morosità, sul canone") as HTMLInputElement;
    fireEvent.change(campo, { target: { value: "4," } });
    expect(campo.value).toBe("4,");
    expect(screen.getAllByRole("table")).toHaveLength(2);
    fireEvent.change(campo, { target: { value: "" } });
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByText(/Una percentuale non si riesce a leggere/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Salva" }));
    expect(inviati).toHaveLength(0);
  });

  it("il segno del canone ripreso resta dopo aver salvato e riaperto", async () => {
    const primo = affittato();
    const inviati = apri(primo);
    fireEvent.click(screen.getByRole("button", { name: "Usa questo regime: Cedolare secca, canone concordato" }));
    fireEvent.click(screen.getByRole("button", { name: "Salva" }));
    await waitFor(() => expect(inviati).toHaveLength(1));
    cleanup();
    apri({ ...primo, ...inviati[0] });
    expect(screen.getByText(/Il canone concordato è stato ripreso da quello libero/)).toBeTruthy();
  });

  it("il pulsante premuto resta al suo posto, cosi' chi usa la tastiera non perde il punto", () => {
    apri(affittato());
    const pulsante = screen.getByRole("button", { name: "Usa questo regime: IRPEF ordinaria, canone libero" });
    pulsante.focus();
    fireEvent.click(pulsante);
    expect(document.activeElement).toBe(pulsante);
    expect(pulsante.getAttribute("aria-label")).toBe("Regime scelto: IRPEF ordinaria, canone libero");
  });

  it("dice quale canone e' stato ripreso, anche quando i due non sono piu' uguali", () => {
    apri(affittato());
    fireEvent.click(screen.getByRole("button", { name: "Usa questo regime: Cedolare secca, canone concordato" }));
    fireEvent.change(screen.getByLabelText("Canone mensile, contratto a canone libero"), {
      target: { value: "900" },
    });
    expect(screen.getByText(/Il canone concordato è stato ripreso da quello libero/)).toBeTruthy();
    expect(screen.queryByText(/I due canoni sono uguali/)).toBeNull();
  });

  it("cambiando immobile la bozza non salvata non passa a quello nuovo", () => {
    const { salva } = salvataggioFinto();
    const primo = affittato();
    const secondo = affittato({ canone_mensile: 500 }, { id: "i2" });
    const { rerender } = render(
      <SezioneReddito immobile={primo} ruolo="membro" salva={salva} rimuovi={null} />,
    );
    const canone = () => screen.getByLabelText("Canone mensile, contratto a canone libero") as HTMLInputElement;
    fireEvent.change(canone(), { target: { value: "1234" } });
    expect(screen.getByText("modifiche non salvate")).toBeTruthy();
    rerender(<SezioneReddito immobile={secondo} ruolo="membro" salva={salva} rimuovi={null} />);
    expect(canone().value).toBe("500");
    expect(screen.queryByText("modifiche non salvate")).toBeNull();
  });

  it("un doppio clic salva una volta, e un rifiuto conserva la bozza", async () => {
    const salva = vi.fn(() => Promise.reject(new Error("il server non risponde")));
    render(<SezioneReddito immobile={affittato()} ruolo="membro" salva={salva} rimuovi={null} />);
    const canone = screen.getByLabelText("Canone mensile, contratto a canone libero") as HTMLInputElement;
    fireEvent.change(canone, { target: { value: "870" } });
    const pulsante = screen.getByRole("button", { name: "Salva" });
    fireEvent.click(pulsante);
    fireEvent.click(pulsante);
    expect((await screen.findByRole("alert")).textContent).toContain("il server non risponde");
    expect(salva).toHaveBeenCalledTimes(1);
    expect(canone.value).toBe("870");
    expect(screen.getByText("modifiche non salvate")).toBeTruthy();
  });

  it("dichiara che la polizza del mutuo resta fuori dal cash flow", () => {
    apri(affittato());
    expect(screen.getByText(/polizza legata al mutuo.*non è compresa/)).toBeTruthy();
  });

  it("un lettore vede tutto e non modifica niente", () => {
    apri(affittato(), "lettore");
    expect(screen.getAllByRole("table")).toHaveLength(2);
    expect(screen.getByText(/sola lettura/)).toBeTruthy();
    for (const pulsante of screen.getAllByRole("button")) {
      expect(pulsante.matches(":disabled")).toBe(true);
    }
    for (const campo of Array.from(document.querySelectorAll("input, select"))) {
      expect(campo.matches(":disabled")).toBe(true);
    }
  });
});
