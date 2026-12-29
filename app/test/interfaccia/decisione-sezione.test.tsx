// @vitest-environment jsdom
//
// Le prove della schermata della decisione: che cosa si legge quando manca un dato, che cosa resta
// a video mentre si corregge un campo, e che cosa parte quando si salva.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Immobile, ImmobileInviato } from "../../src/condiviso/immobile";
import { leggiAnalisi, leggiOperazione, SEZIONE } from "../../src/condiviso/ipotesi";
import type { Ruolo } from "../../src/condiviso/ruoli";
import { VERIFICHE } from "../../src/condiviso/verifiche.generate";
import { valutaOperazione } from "../../src/motore/analisi";
import { SezioneDecisione } from "../../src/sezioni/decisione/sezione";

import { immobileFinto, salvataggioFinto } from "./finti";

afterEach(cleanup);

const IPOTESI = {
  [SEZIONE.gestione]: { canone_mensile: 750 },
  [SEZIONE.finanziamento]: { importo: 120_000, tasso_annuo: 0.032, durata_anni: 25, tipo: "fisso" },
};

function apri(immobile: Immobile | null, ruolo: Ruolo = "membro") {
  const { inviati, salva } = salvataggioFinto(immobile);
  const vista = render(<SezioneDecisione immobile={immobile} ruolo={ruolo} salva={salva} rimuovi={null} />);
  return { inviati, salva, ...vista };
}

const completo = (altro: Record<string, unknown> = {}) =>
  immobileFinto({ ipotesi: { ...IPOTESI, ...altro } });

const testo = () => document.body.textContent ?? "";
const salvaBottone = () => screen.getByRole("button", { name: "Salva" }) as HTMLButtonElement;
const scrivi = (etichetta: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(etichetta), { target: { value } });

describe("l'area della decisione", () => {
  it("senza un immobile dice cosa fare", () => {
    apri(null);
    expect(screen.getByText(/Scegli un immobile/)).toBeTruthy();
    expect(screen.queryByLabelText(/Orizzonte/)).toBeNull();
  });

  it("su un immobile vuoto spiega che cosa manca e non mostra tabelle ne' numeri finti", () => {
    apri(immobileFinto({ prezzo: 0, rendita_catastale: 0 }));
    expect(screen.getAllByText(/Non si può calcolare\. Manca: .*canone/).length).toBe(5);
    expect(screen.queryAllByRole("table")).toHaveLength(0);
    expect(testo()).not.toMatch(/NaN|Infinity|∞/);
  });

  it("mostra indicatori, tabelle e simulazione di un immobile completo", () => {
    apri(completo());
    expect(screen.getAllByRole("table")).toHaveLength(5);
    expect(screen.getByRole("table", { name: /Mille futuri simulati/ })).toBeTruthy();
    const anni = screen.getByRole("table", { name: /L'anno zero è l'acquisto/ });
    expect(within(anni).getAllByRole("row")).toHaveLength(1 + 26);
    expect(screen.getByText(/Prezzo massimo per il 4,0% netto/)).toBeTruthy();
    expect(screen.getByText(/Il mutuo è a tasso fisso, quindi/)).toBeTruthy();
    expect(screen.getByText(/verifiche ancora aperte prima dell'acquisto/)).toBeTruthy();
    expect(testo()).not.toMatch(/NaN|Infinity|∞/);
  });

  it("il DSCR appena sotto uno si legge sotto uno, fra gli indicatori e negli scenari", () => {
    const con = (canone_mensile: number) => completo({ [SEZIONE.gestione]: { canone_mensile } });
    const dscrDi = (canone: number) => {
      const immobile = con(canone);
      return valutaOperazione(leggiOperazione(immobile), leggiAnalisi(immobile.ipotesi)).metriche.dscr;
    };
    let [basso, alto] = [100, 5_000];
    while (alto - basso > 0.001) {
      const mezzo = (basso + alto) / 2;
      if (dscrDi(mezzo) < 0.998) basso = mezzo;
      else alto = mezzo;
    }
    apri(con(alto));
    expect(screen.getByText(/DSCR/, { selector: "dt" }).nextSibling?.textContent).toMatch(/^0,998/);
    const scenari = screen.getByRole("table", { name: /tre gruppi di ipotesi/ });
    expect(within(scenari).getByRole("row", { name: /^base/ }).textContent).toContain("0,998");
  });

  it("un prezzo che manca l'obiettivo di poco non mostra la percentuale dell'obiettivo", () => {
    const immobile = completo();
    const { rendimentoNetto } = valutaOperazione(
      leggiOperazione(immobile),
      leggiAnalisi(immobile.ipotesi),
    ).metriche;
    // Appena sopra il rendimento di oggi, quanto basta a leggersi uguale con un decimale solo.
    apri(completo({ [SEZIONE.analisi]: { rendimento_obiettivo: rendimentoNetto + 0.00001 } }));
    const riga = within(screen.getByRole("table", { name: /sette prezzi/ })).getByRole("row", { name: /^attuale/ });
    expect(riga.textContent).toMatch(/non raggiunto$/);
    const mostrato = riga.querySelectorAll("td")[4].textContent ?? "";
    expect(Number(mostrato.replace("%", "").replace(",", ".")) / 100).toBeLessThan(rendimentoNetto + 0.00001);
  });

  it("davanti a otto, undici e zero mette l'articolo che si pronuncia", () => {
    apri(completo({ [SEZIONE.analisi]: { rendimento_obiettivo: 0.08 } }));
    expect(screen.getByRole("columnheader", { name: "Obiettivo dell'8,0%" })).toBeTruthy();
    expect(screen.getByText(/resta sotto l'8,0%/)).toBeTruthy();
    expect(testo()).not.toMatch(/\b(il|al|del) (8|11|1|0),/);
  });

  it("non pronuncia verdetti", () => {
    apri(completo({ [SEZIONE.analisi]: { canone_alternativo_mensile: 600 } }));
    expect(testo()).not.toMatch(/conviene comprare|conviene restare|\bcompra!|operazione buona/i);
  });

  it("un obiettivo irraggiungibile lo dice, senza prezzo", () => {
    apri(completo({ [SEZIONE.gestione]: { canone_mensile: 100 } }));
    scrivi(/^Rendimento netto obiettivo/, "30");
    expect(screen.getByText(/nessun prezzo raggiunge il 30,0%/)).toBeTruthy();
    expect(screen.queryByText(/Prezzo massimo per/)).toBeNull();
  });

  it("il confronto con l'affitto compare solo con un canone alternativo", () => {
    apri(completo());
    expect(screen.queryByText("Comprare o restare in affitto")).toBeNull();
    scrivi(/^Canone mensile se restassi/, "600");
    expect(screen.getByText("Comprare o restare in affitto")).toBeTruthy();
    expect(screen.getByText(/Patrimonio comprando, dopo 25 anni/)).toBeTruthy();
  });

  it("il confronto con l'affitto non pretende un canone da incassare", () => {
    apri(immobileFinto({ ipotesi: { [SEZIONE.analisi]: { canone_alternativo_mensile: 600, abitazione_principale: true } } }));
    expect(screen.getByText(/Patrimonio comprando/)).toBeTruthy();
  });

  it("con una bozza non valida tiene i numeri di prima e non lascia salvare", () => {
    const { salva } = apri(completo());
    scrivi(/^Orizzonte/, "10");
    const righe = () =>
      within(screen.getByRole("table", { name: /L'anno zero/ })).getAllByRole("row").length;
    expect(righe()).toBe(1 + 11);
    scrivi(/^Orizzonte/, "");
    expect(screen.getByRole("alert").textContent).toMatch(/Orizzonte.*fra 1 e 40/);
    expect(screen.getByText(/ultima versione valida/)).toBeTruthy();
    expect(righe()).toBe(1 + 11);
    expect(salvaBottone().disabled).toBe(true);
    fireEvent.click(salvaBottone());
    expect(salva).not.toHaveBeenCalled();
  });

  it("i numeri dell'immobile precedente non fanno da riserva a quello nuovo", () => {
    const { salva, rerender } = apri(completo());
    scrivi(/^Orizzonte/, "0");
    const altro = immobileFinto({ id: "i2", ipotesi: { [SEZIONE.analisi]: { rendimento_obiettivo: 9 } } });
    rerender(<SezioneDecisione immobile={altro} ruolo="membro" salva={salva} rimuovi={null} />);
    expect(screen.getByText(/quando le ipotesi sono tutte valide/)).toBeTruthy();
    expect(screen.queryAllByRole("table")).toHaveLength(0);
  });

  it("la simulazione segue la bozza valida", () => {
    apri(completo());
    const mediana = () =>
      within(screen.getByRole("table", { name: /Mille futuri/ })).getAllByRole("row")[4].textContent;
    const prima = mediana();
    scrivi(/^Rivalutazione annua/, "-1");
    expect(mediana()).not.toBe(prima);
  });

  it("dichiara il limite della simulazione sulla locazione breve, e solo li'", () => {
    const { unmount } = apri(completo());
    expect(screen.queryByText(/pensate per la locazione lunga/)).toBeNull();
    unmount();
    apri(completo({ [SEZIONE.gestione]: { regime: "breve_prima_unita", ricavi_lordi_brevi_annui: 18_000 } }));
    expect(screen.getByText(/pensate per la locazione lunga/)).toBeTruthy();
    expect(screen.queryByRole("columnheader", { name: "Mesi sfitti" })).toBeNull();
  });

  it("salvando conserva le sezioni altrui e i campi che non governa", async () => {
    const verifiche = { v01: { stato: "fatto", note: "visura" } };
    const { inviati } = apri(
      completo({ [SEZIONE.verifiche]: verifiche, [SEZIONE.analisi]: { canone_concordato_mensile: 610, futuro: 1 } }),
    );
    scrivi(/^Rendimento netto obiettivo/, "5");
    fireEvent.click(salvaBottone());
    await waitFor(() => expect(inviati.length).toBe(1));
    const { ipotesi } = inviati[0];
    expect(ipotesi[SEZIONE.verifiche]).toEqual(verifiche);
    expect(ipotesi[SEZIONE.gestione]).toEqual(IPOTESI[SEZIONE.gestione]);
    const analisi = ipotesi[SEZIONE.analisi] as Record<string, number>;
    expect(analisi.rendimento_obiettivo).toBeCloseTo(0.05, 12);
    expect(analisi).toMatchObject({ canone_concordato_mensile: 610, futuro: 1 });
  });

  it("accetta una rivalutazione negativa battuta un carattere alla volta, e la salva", async () => {
    const { inviati } = apri(completo());
    const campo = screen.getByLabelText(/^Rivalutazione annua/) as HTMLInputElement;
    for (const parziale of ["", "-", "-1", "-1,", "-1,5"]) {
      fireEvent.change(campo, { target: { value: parziale } });
      expect(campo.value).toBe(parziale);
      expect(salvaBottone().disabled).toBe(parziale === "" || parziale === "-");
      expect(testo()).not.toMatch(/NaN/);
    }
    fireEvent.click(salvaBottone());
    await waitFor(() => expect(inviati).toHaveLength(1));
    expect(inviati[0].ipotesi[SEZIONE.analisi]).toMatchObject({ rivalutazione_immobile: -0.015 });
  });

  it("cio' che si scrive mentre salva resta, e un secondo clic non manda un secondo invio", async () => {
    const immobile = completo();
    let risolvi: (i: Immobile) => void = () => undefined;
    const salva = vi.fn((_corpo: ImmobileInviato) => new Promise<Immobile>((r) => (risolvi = r)));
    const { rerender } = render(<SezioneDecisione immobile={immobile} ruolo="membro" salva={salva} rimuovi={null} />);
    scrivi(/^Orizzonte/, "10");
    const bottone = salvaBottone();
    fireEvent.click(bottone);
    fireEvent.click(bottone);
    expect(salva).toHaveBeenCalledTimes(1);
    scrivi(/^Orizzonte/, "11");
    const salvato = { ...immobile, ...salva.mock.calls[0][0], aggiornato_il: "2026-12-25T10:00:00.000Z" };
    await act(async () => {
      risolvi(salvato);
      rerender(<SezioneDecisione immobile={salvato} ruolo="membro" salva={salva} rimuovi={null} />);
    });
    expect((screen.getByLabelText(/^Orizzonte/) as HTMLInputElement).value).toBe("11");
    expect(screen.getByText("modifiche non salvate")).toBeTruthy();
  });

  it("se il salvataggio fallisce dice perche' e tiene la bozza", async () => {
    const salva = vi.fn(async () => Promise.reject(new Error("server irraggiungibile")));
    render(<SezioneDecisione immobile={completo()} ruolo="membro" salva={salva} rimuovi={null} />);
    scrivi(/^Orizzonte/, "10");
    fireEvent.click(salvaBottone());
    expect((await screen.findByRole("alert")).textContent).toMatch(/server irraggiungibile/);
    expect((screen.getByLabelText(/^Orizzonte/) as HTMLInputElement).value).toBe("10");
    expect(screen.getByText("modifiche non salvate")).toBeTruthy();
    expect(salvaBottone().disabled).toBe(false);
  });

  it("chiuse le verifiche dell'acquisto non ne conta zero come se fossero aperte", () => {
    const esiti = Object.fromEntries(
      VERIFICHE.map((v) => [v.id, { stato: v.fase === "Se si affitta" ? "da fare" : "fatto", note: "" }]),
    );
    apri(completo({ [SEZIONE.verifiche]: esiti }));
    expect(screen.getByText(/Nessuna verifica aperta prima dell'acquisto/)).toBeTruthy();
    expect(testo()).toMatch(/Per affittare ne restano 3, nell'area Immobile/);
  });

  it("il patrimonio con cui confronta la perdita e' il solo esborso iniziale", () => {
    apri(completo());
    expect(screen.getByText(/meno di quanto hai messo all'inizio/)).toBeTruthy();
  });

  it("un lettore vede tutto e non modifica niente", () => {
    apri(completo(), "lettore");
    expect(screen.getAllByRole("table")).toHaveLength(5);
    expect(salvaBottone().disabled).toBe(true);
    for (const gruppo of screen.getAllByRole("group")) {
      expect((gruppo as HTMLFieldSetElement).disabled).toBe(true);
    }
  });
});
