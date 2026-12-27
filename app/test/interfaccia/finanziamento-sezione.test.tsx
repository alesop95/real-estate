// @vitest-environment jsdom
//
// Le prove della schermata del finanziamento, cioe' di cio' che ha bisogno di un documento.

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Immobile } from "../../src/condiviso/immobile";
import { leggiAnalisi, leggiOperazione, SEZIONE } from "../../src/condiviso/ipotesi";
import type { Ruolo } from "../../src/condiviso/ruoli";
import { valutaOperazione } from "../../src/motore/analisi";
import { SezioneFinanziamento } from "../../src/sezioni/finanziamento/sezione";

import { immobileFinto, salvataggioFinto } from "./finti";

afterEach(cleanup);

const CON_MUTUO = { [SEZIONE.finanziamento]: { importo: 120_000, tasso_annuo: 0.032, durata_anni: 25 } };

function apri(ipotesi: Record<string, unknown> = CON_MUTUO, ruolo: Ruolo = "membro") {
  const immobile = immobileFinto({ ipotesi });
  const { inviati, salva } = salvataggioFinto(immobile);
  const vista = render(<SezioneFinanziamento immobile={immobile} ruolo={ruolo} salva={salva} rimuovi={null} />);
  const riapri = (altro: Immobile) =>
    vista.rerender(<SezioneFinanziamento immobile={altro} ruolo={ruolo} salva={salva} rimuovi={null} />);
  return { immobile, inviati, riapri };
}

const scrivi = (nome: string | RegExp, valore: string) =>
  fireEvent.change(screen.getByLabelText(nome), { target: { value: valore } });

const testo = () => document.body.textContent ?? "";

describe("l'area del finanziamento", () => {
  it("senza un immobile aperto dice cosa fare", () => {
    render(<SezioneFinanziamento immobile={null} ruolo="membro" salva={salvataggioFinto().salva} rimuovi={null} />);
    expect(screen.getByText(/Scegli un immobile dall'elenco/)).toBeTruthy();
    expect(screen.queryByLabelText(/Tasso annuo/)).toBeNull();
  });

  it("su un immobile vuoto spiega che cosa manca, senza numeri inventati", () => {
    apri({});
    expect(screen.getByText(/La rata non si può calcolare/).textContent).toMatch(/Costo dell'operazione/);
    expect(screen.queryByText("Piano di ammortamento")).toBeNull();
    expect(testo()).not.toMatch(/NaN|Infinity|∞/);
  });

  it("mostra la rata, e l'importo in sola lettura con il posto in cui si cambia", () => {
    apri();
    expect(screen.getByText("Rata mensile").nextSibling?.textContent).toMatch(/^581,61/);
    expect(screen.getByText("Importo richiesto alla banca").nextSibling?.textContent).toMatch(/^120\.000/);
    expect(screen.queryByLabelText(/Importo richiesto/)).toBeNull();
    const piano = screen.getByRole("table", { name: "Piano base, anno per anno" });
    expect(within(piano).getAllByRole("row")).toHaveLength(26);
  });

  it("apre il piano mese per mese solo su richiesta", () => {
    apri();
    const nome = "Piano base, mese per mese";
    expect(screen.queryByRole("table", { name: nome })).toBeNull();
    const dettagli = screen.getByText(/Mese per mese \(300 rate\)/).closest("details")!;
    dettagli.open = true;
    fireEvent(dettagli, new Event("toggle"));
    expect(within(screen.getByRole("table", { name: nome })).getAllByRole("row")).toHaveLength(301);
  });

  it("confronta i piani appena si dichiara un versamento", () => {
    apri();
    expect(screen.getByText(/per confrontare il piano base/)).toBeTruthy();
    scrivi("Versamento in più ogni mese", "200");
    const tabella = screen.getByRole("table", { name: "Il piano base e quello simulato" });
    expect(within(tabella).getByText("Interessi risparmiati")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Piano da mostrare"), { target: { value: "simulato" } });
    expect(screen.getByRole("table", { name: "Piano simulato, anno per anno" })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Versamenti anticipati" })).toBeTruthy();
    // Tolto l'evento il piano scelto sparisce, e la tabella torna al base invece di svuotarsi.
    scrivi("Versamento in più ogni mese", "0");
    expect(screen.getByRole("table", { name: "Piano base, anno per anno" })).toBeTruthy();
  });

  it("accetta un gradino negativo battuto un carattere alla volta, e lo salva", async () => {
    const { inviati } = apri();
    fireEvent.click(screen.getByRole("button", { name: "Aggiungi un gradino" }));
    const campo = screen.getByLabelText("Gradino 1, variazione in punti") as HTMLInputElement;
    for (const parziale of ["-", "-0", "-0,", "-0,5"]) {
      fireEvent.change(campo, { target: { value: parziale } });
      expect(campo.value).toBe(parziale);
    }
    expect(screen.getByText("2,70%")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Salva" }));
    await waitFor(() => expect(inviati).toHaveLength(1));
    expect(inviati[0].ipotesi[SEZIONE.simulatore]).toMatchObject({
      gradini: [{ dal_mese: 13, variazione: -0.005 }],
    });
  });

  it("avverte quando il debito non si estingue", () => {
    apri({
      ...CON_MUTUO,
      [SEZIONE.simulatore]: { gradini: [{ dal_mese: 2, variazione: 0.06 }], effetto: "riduci_durata" },
    });
    expect(screen.getByText(/il debito non si estingue/)).toBeTruthy();
    expect(screen.getByText("non si chiude")).toBeTruthy();
    expect(screen.queryByText("Interessi risparmiati")).toBeNull();
    expect(screen.queryByText(/Tempo in più/)).toBeNull();
  });

  it("la surroga aspetta un tasso, poi mostra insieme risparmio e pareggio", () => {
    apri();
    expect(screen.getByText(/Indica il tasso offerto/)).toBeTruthy();
    scrivi("Tasso offerto, in percentuale", "2,1");
    expect(screen.getByText("Risparmio totale")).toBeTruthy();
    expect(screen.getByText("Pareggio").nextSibling?.textContent).toMatch(/^al mese/);
  });

  it("un tasso scritto male si segnala e non entra nel calcolo", () => {
    apri();
    scrivi("Tasso offerto, in percentuale", "due");
    expect(screen.getByRole("alert").textContent).toMatch(/fra 0 e 20/);
    expect(screen.queryByText("Risparmio totale")).toBeNull();
  });

  it("un tasso offerto illeggibile non cancella l'offerta salvata, svuotarlo invece si'", async () => {
    const { inviati } = apri({ ...CON_MUTUO, [SEZIONE.simulatore]: { surroga_tasso_annuo: 0.021 } });
    const salva = () => fireEvent.click(screen.getByRole("button", { name: "Salva" }));
    scrivi("Tasso offerto, in percentuale", "2,1x");
    expect(screen.queryByText("Risparmio totale")).toBeNull();
    salva();
    expect(screen.getByText(/Un campo non si riesce a leggere/)).toBeTruthy();
    expect(inviati).toHaveLength(0);
    scrivi("Tasso offerto, in percentuale", "");
    salva();
    await waitFor(() => expect(inviati).toHaveLength(1));
    expect(inviati[0].ipotesi[SEZIONE.simulatore]).toMatchObject({ surroga_tasso_annuo: null });
  });

  it("il DSCR sotto uno non si mostra come uno", () => {
    const con = (canone_mensile: number) => ({ ...CON_MUTUO, [SEZIONE.gestione]: { canone_mensile } });
    const dscr = () => screen.getByText(/DSCR/, { selector: "dt" }).nextSibling?.textContent ?? "";
    // Il canone si cerca col motore, perche' la soglia non resti legata ai parametri di oggi.
    let [basso, alto] = [100, 5_000];
    const valore = (canone: number) => {
      const immobile = immobileFinto({ ipotesi: con(canone) });
      return valutaOperazione(leggiOperazione(immobile), leggiAnalisi(immobile.ipotesi)).metriche.dscr;
    };
    while (alto - basso > 0.001) {
      const mezzo = (basso + alto) / 2;
      if (valore(mezzo) < 0.998) basso = mezzo;
      else alto = mezzo;
    }
    apri(con(alto));
    expect(dscr()).toMatch(/^0,998/);
  });

  it("il tasso si legge come lo si e' scritto, anche con tre decimali", async () => {
    const { inviati } = apri();
    const campo = screen.getByLabelText(/Tasso annuo nominale/) as HTMLInputElement;
    fireEvent.change(campo, { target: { value: "3,125" } });
    expect(campo.value).toBe("3,125");
    fireEvent.click(screen.getByRole("button", { name: "Salva" }));
    await waitFor(() => expect(inviati).toHaveLength(1));
    expect(inviati[0].ipotesi[SEZIONE.finanziamento]).toMatchObject({ tasso_annuo: 0.03125 });
  });

  it("un tasso svuotato non diventa un mutuo gratuito", () => {
    apri();
    scrivi(/Tasso annuo nominale/, "");
    expect(screen.getByText(/Manca: il tasso annuo/)).toBeTruthy();
    expect(screen.getByText("Rata mensile").nextSibling?.textContent).toBe("non calcolabile");
  });

  it("togliendo un gradino il suo testo non passa a quello che resta", () => {
    apri();
    const aggiungi = screen.getByRole("button", { name: "Aggiungi un gradino" });
    fireEvent.click(aggiungi);
    fireEvent.click(aggiungi);
    scrivi("Gradino 1, variazione in punti", "abc");
    fireEvent.click(screen.getByRole("button", { name: "Togli il gradino 1" }));
    expect((screen.getByLabelText("Gradino 1, variazione in punti") as HTMLInputElement).value).toBe("");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("se il salvataggio fallisce la bozza resta, e due clic mandano una richiesta sola", async () => {
    const salva = vi.fn(async (): Promise<Immobile> => {
      throw new Error("rete assente");
    });
    render(
      <SezioneFinanziamento immobile={immobileFinto({ ipotesi: CON_MUTUO })} ruolo="membro" salva={salva} rimuovi={null} />,
    );
    scrivi("Durata in anni", "20");
    const bottone = screen.getByRole("button", { name: "Salva" });
    fireEvent.click(bottone);
    fireEvent.click(bottone);
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/rete assente/));
    expect(salva).toHaveBeenCalledTimes(1);
    expect((screen.getByLabelText("Durata in anni") as HTMLInputElement).value).toBe("20");
    expect(screen.getByText("modifiche non salvate")).toBeTruthy();
  });

  it("un campo svuotato non produce NaN", () => {
    apri();
    scrivi("Durata in anni", "");
    expect(screen.getByText(/Manca: la durata in anni/)).toBeTruthy();
    expect(testo()).not.toMatch(/NaN|Infinity|∞/);
  });

  it("salvando non tocca le sezioni delle altre aree", async () => {
    const altrui = { v01: { stato: "fatto", note: "visura" } };
    const { inviati } = apri({ ...CON_MUTUO, [SEZIONE.verifiche]: altrui, ignota: { x: 1 } });
    scrivi("Durata in anni", "20");
    fireEvent.click(screen.getByRole("button", { name: "Salva" }));
    await waitFor(() => expect(inviati).toHaveLength(1));
    expect(inviati[0].ipotesi).toMatchObject({ [SEZIONE.verifiche]: altrui, ignota: { x: 1 } });
    expect(inviati[0].ipotesi[SEZIONE.finanziamento]).toMatchObject({ importo: 120_000, durata_anni: 20 });
  });

  it("cambiando immobile non resta il testo di quello precedente", () => {
    const { immobile, riapri } = apri();
    scrivi("Tasso offerto, in percentuale", "due");
    riapri({ ...immobile, id: "i2" });
    expect((screen.getByLabelText("Tasso offerto, in percentuale") as HTMLInputElement).value).toBe("");
  });

  it("un lettore vede tutto e non modifica nulla", () => {
    apri({ ...CON_MUTUO, [SEZIONE.simulatore]: { gradini: [{ dal_mese: 13, variazione: 0.01 }] } }, "lettore");
    expect(screen.getByText(/sola lettura/)).toBeTruthy();
    expect(screen.getByText("Rata mensile")).toBeTruthy();
    for (const c of Array.from(document.querySelectorAll("input, fieldset select, fieldset button"))) {
      expect(c.matches(":disabled")).toBe(true);
    }
    expect(screen.getByRole("button", { name: "Salva" }).hasAttribute("disabled")).toBe(true);
    // Scegliere quale piano guardare non e' una modifica.
    expect(screen.getByLabelText("Piano da mostrare").matches(":disabled")).toBe(false);
  });
});
