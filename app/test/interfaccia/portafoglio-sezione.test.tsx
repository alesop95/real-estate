// @vitest-environment jsdom
//
// Le prove della schermata del portafoglio: che la tabella dica cio' che non sa, che le
// intestazioni ordinino anche per chi non le vede, e che dal file non si crei niente senza
// conferma ne' due volte.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Immobile, ImmobileInviato } from "../../src/condiviso/immobile";
import { SEZIONE } from "../../src/condiviso/ipotesi";
import type { Ruolo } from "../../src/condiviso/ruoli";
import { ErroreApi } from "../../src/interfaccia/cliente";
import { SezionePortafoglio } from "../../src/sezioni/portafoglio/sezione";

import { immobileFinto, salvataggioFinto } from "./finti";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const locato = (canone: number, parziale: Partial<Immobile>) =>
  immobileFinto({ ipotesi: { [SEZIONE.gestione]: { canone_mensile: canone } }, ...parziale });

const TRE = [
  immobileFinto({ id: "a", titolo: "Senza canone" }),
  locato(500, { id: "b", titolo: "Rende poco" }),
  locato(900, { id: "c", titolo: "Rende molto" }),
];

function mostra(
  immobili: Immobile[],
  altro: { ruolo?: Ruolo; crea?: (c: ImmobileInviato) => Promise<Immobile>; apri?: (id: string) => void } = {},
) {
  const { ruolo = "membro", crea = salvataggioFinto().salva, apri = vi.fn() } = altro;
  return render(<SezionePortafoglio immobili={immobili} ruolo={ruolo} apri={apri} crea={crea} />);
}

const titoli = () =>
  screen
    .getAllByRole("row")
    .slice(1)
    .map((r) => within(r).getByRole("button").textContent);

const colonna = (nome: string) => screen.getByRole("columnheader", { name: nome });

describe("il confronto", () => {
  it("parte dal rendimento netto migliore e lascia in fondo chi non lo sa", () => {
    mostra(TRE);
    expect(titoli()).toEqual(["Rende molto", "Rende poco", "Senza canone"]);
    expect(colonna("Rendimento netto").getAttribute("aria-sort")).toBe("descending");
    expect(screen.getAllByText("manca: canone")).toHaveLength(3);
    expect(screen.getAllByText("senza mutuo")).toHaveLength(3);
  });

  it("un clic sull'intestazione rovescia l'ordine e lo dichiara, e l'ignoto resta in fondo", () => {
    mostra(TRE);
    fireEvent.click(screen.getByRole("button", { name: "Rendimento netto" }));
    expect(colonna("Rendimento netto").getAttribute("aria-sort")).toBe("ascending");
    expect(titoli()).toEqual(["Rende poco", "Rende molto", "Senza canone"]);
    fireEvent.click(screen.getByRole("button", { name: "Immobile" }));
    expect(colonna("Rendimento netto").getAttribute("aria-sort")).toBe("none");
    expect(titoli()).toEqual(["Rende molto", "Rende poco", "Senza canone"]);
  });

  it("nasconde gli scartati dicendo quanti sono, e li rimostra", () => {
    mostra([...TRE, immobileFinto({ id: "d", titolo: "Scartato", stato: "scartato" })]);
    expect(screen.queryByRole("button", { name: "Scartato" })).toBeNull();
    expect(screen.getByText(/Nascosti dal filtro: 1 scartato/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText("scartato (1)"));
    expect(screen.getByRole("button", { name: "Scartato" })).toBeTruthy();
    expect(screen.queryByText(/Nascosti dal filtro/)).toBeNull();
  });

  it("quando il filtro nasconde tutto lo dice", () => {
    mostra([immobileFinto({ stato: "scartato" })]);
    expect(screen.getByText(/Il filtro nasconde tutti gli immobili/)).toBeTruthy();
  });

  it("apre l'immobile scelto", () => {
    const apri = vi.fn();
    mostra(TRE, { apri });
    fireEvent.click(screen.getByRole("button", { name: "Rende poco" }));
    expect(apri).toHaveBeenCalledWith("b");
  });

  it("dichiara che il confronto mescola ipotesi e predefiniti", () => {
    mostra(TRE);
    expect(screen.getByText(/mescola ipotesi dichiarate e valori predefiniti: 3 immobili/)).toBeTruthy();
    expect(screen.getAllByText("predefiniti in parte: gestione")).toHaveLength(2);
  });

  it("vuoto dice che cosa fare, secondo il ruolo", () => {
    mostra([]);
    expect(screen.getByText(/Creane uno nell'area Immobile/)).toBeTruthy();
    expect(screen.getByLabelText("File JSON da importare")).toBeTruthy();
    cleanup();
    mostra([], { ruolo: "lettore" });
    expect(screen.getByText(/chiedi a un collega/)).toBeTruthy();
    expect(screen.queryByLabelText("File JSON da importare")).toBeNull();
  });
});

describe("l'esportazione", () => {
  it("avverte e scarica tutti gli immobili, anche quelli nascosti", async () => {
    let blob: Blob | undefined;
    // jsdom non ha gli indirizzi per i blob: si sostituiscono, e il documento si legge da li'.
    Object.assign(URL, {
      createObjectURL: vi.fn((b: Blob) => ((blob = b), "blob:prova")),
      revokeObjectURL: vi.fn(),
    });
    let nome = "";
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      nome = this.download;
    });
    mostra([...TRE, immobileFinto({ id: "d", stato: "scartato" })]);
    expect(screen.getByText(/contiene i dati dell'organizzazione/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Scarica 4 immobili/ }));
    expect(nome).toMatch(/^valutazione-immobili-\d{4}-\d{2}-\d{2}\.json$/);
    const testo = await new Promise<string>((fatto) => {
      const lettore = new FileReader();
      lettore.onload = () => fatto(String(lettore.result));
      lettore.readAsText(blob!);
    });
    const documento = JSON.parse(testo);
    expect(documento).toMatchObject({ formato: "valutazione-immobili", versione: 1 });
    expect(documento.immobili.map((i: { id: string }) => i.id)).toEqual(["a", "b", "c", "d"]);
  });
});

describe("l'importazione", () => {
  const voce = (n: number, altro: object = {}) => ({
    titolo: `Casa ${n}`,
    comune: "Prova",
    prezzo: 100_000,
    ipotesi: { registro: { id: `house_${n}`, data: "2026-12-01" } },
    ...altro,
  });

  function scegliFile(contenuto: unknown) {
    const testo = typeof contenuto === "string" ? contenuto : JSON.stringify(contenuto);
    const file = new File([testo], "immobili.json", { type: "application/json" });
    // La versione di jsdom in uso non ha File.text, che ogni browser ha.
    Object.defineProperty(file, "text", { value: async () => testo });
    fireEvent.change(screen.getByLabelText("File JSON da importare"), { target: { files: [file] } });
  }

  const documento = (...immobili: unknown[]) => ({ formato: "valutazione-immobili", versione: 1, immobili });

  it("mostra prima che cosa farebbe, e senza conferma non crea niente", async () => {
    const { salva } = salvataggioFinto();
    const presente = immobileFinto({ titolo: "Gia' qui", ipotesi: { registro: { id: "house_1" } } });
    mostra([presente], { crea: salva });
    scegliFile(documento(voce(1), voce(2), voce(2), voce(3, { prezzo: -5 })));
    expect(await screen.findByText("Da creare (1)")).toBeTruthy();
    expect(screen.getByText("Saltati perché già presenti (2)")).toBeTruthy();
    expect(screen.getByText(/già in elenco come "Gia' qui"/)).toBeTruthy();
    expect(screen.getByText(/ripetuta nel file: vale la prima/)).toBeTruthy();
    expect(screen.getByText(/prezzo: fuori dall'intervallo/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Annulla" }));
    expect(screen.queryByText("Da creare (1)")).toBeNull();
    expect(salva).not.toHaveBeenCalled();
  });

  it("un file estraneo si rifiuta con la ragione", async () => {
    mostra([]);
    scegliFile("non json");
    expect((await screen.findByRole("alert")).textContent).toMatch(/non è JSON/);
  });

  it("dopo un rifiuto dice chi manca, e ritenta solo quello", async () => {
    const chiesti: string[] = [];
    let rifiuta = true;
    const crea = vi.fn(async (c: ImmobileInviato) => {
      chiesti.push(c.titolo);
      if (c.titolo === "Casa 2" && rifiuta) throw new ErroreApi(422, [], "titolo: non va");
      return immobileFinto({ ...c, id: `server-${c.titolo}` });
    });
    mostra([], { crea });
    scegliFile(documento(voce(1), voce(2), voce(3)));
    fireEvent.click(await screen.findByRole("button", { name: "Crea 3 immobili" }));
    expect(await screen.findByText("Creati 2 di 3.")).toBeTruthy();
    expect(screen.getByText(/Casa 2, Prova - non creato: titolo: non va/)).toBeTruthy();

    rifiuta = false;
    fireEvent.click(await screen.findByRole("button", { name: "Riprova con 1 immobile" }));
    expect(await screen.findByText("Creati 3 di 3.")).toBeTruthy();
    expect(chiesti).toEqual(["Casa 1", "Casa 2", "Casa 3", "Casa 2"]);
    expect(screen.queryByRole("button", { name: /Riprova/ })).toBeNull();
  });

  it("le voci appena create non vengono poi raccontate come saltate", async () => {
    // Il guscio aggiunge all'elenco cio' che si crea: la schermata si ridisegna con quelle righe.
    const { salva } = salvataggioFinto();
    const { rerender } = mostra([], { crea: salva });
    scegliFile(documento(voce(1)));
    fireEvent.click(await screen.findByRole("button", { name: "Crea 1 immobile" }));
    await screen.findByText("Creati 1 di 1.");
    const creato = await salva.mock.results[0].value;
    rerender(<SezionePortafoglio immobili={[creato]} ruolo="membro" apri={vi.fn()} crea={salva} />);
    expect(screen.getByText("Creati 1 di 1.")).toBeTruthy();
    expect(screen.queryByText(/Saltati/)).toBeNull();
  });

  it("se la risposta non arriva si ferma, e ritenta l'incerto solo su dichiarazione", async () => {
    let cade = true;
    const crea = vi.fn(async (c: ImmobileInviato) => {
      if (c.titolo === "Casa 1" && cade) throw new TypeError("rete assente");
      return immobileFinto({ ...c, id: c.titolo });
    });
    mostra([], { crea });
    scegliFile(documento(voce(1), voce(2)));
    fireEvent.click(await screen.findByRole("button", { name: "Crea 2 immobili" }));
    expect(await screen.findByText(/non ha confermato la creazione di "Casa 1"/)).toBeTruthy();
    expect(screen.getByText(/Casa 2, Prova - non ancora tentato/)).toBeTruthy();
    expect(crea).toHaveBeenCalledTimes(1);

    cade = false;
    fireEvent.click(screen.getByRole("button", { name: "Riprova con 1 immobile" }));
    await waitFor(() => expect(crea.mock.calls.map(([c]) => c.titolo)).toEqual(["Casa 1", "Casa 2"]));
    fireEvent.click(await screen.findByLabelText(/Ho controllato/));
    fireEvent.click(screen.getByRole("button", { name: "Riprova con 1 immobile" }));
    expect(await screen.findByText("Creati 2 di 2.")).toBeTruthy();
  });

  it("un doppio clic sulla conferma crea una volta sola", async () => {
    let libera = () => {};
    const attesa = new Promise<void>((fatto) => (libera = fatto));
    const crea = vi.fn(async (c: ImmobileInviato) => {
      await attesa;
      return immobileFinto({ ...c, id: c.titolo });
    });
    mostra([], { crea });
    scegliFile(documento(voce(1), voce(2)));
    const conferma = await screen.findByRole("button", { name: "Crea 2 immobili" });
    fireEvent.click(conferma);
    fireEvent.click(conferma);
    expect(crea).toHaveBeenCalledTimes(1);
    libera();
    expect(await screen.findByText("Creati 2 di 2.")).toBeTruthy();
    expect(crea).toHaveBeenCalledTimes(2);
  });

  it("scelti due file di seguito vale l'ultimo, anche se il primo finisce dopo", async () => {
    mostra([]);
    let finisciPrimo = (_testo: string) => {};
    const lento = new File([""], "lento.json");
    Object.defineProperty(lento, "text", {
      value: () => new Promise<string>((fatto) => (finisciPrimo = fatto)),
    });
    fireEvent.change(screen.getByLabelText("File JSON da importare"), { target: { files: [lento] } });
    scegliFile(documento(voce(2)));
    expect(await screen.findByText(/immobili\.json: 1 voce/)).toBeTruthy();
    await act(async () => finisciPrimo(JSON.stringify(documento(voce(1)))));
    expect(screen.getByText(/immobili\.json: 1 voce/)).toBeTruthy();
    expect(screen.queryByText(/lento\.json/)).toBeNull();
  });

  it("un file esportato da qui e importato altrove due volte non crea doppioni", async () => {
    // Il server assegna un id nuovo, quindi l'elenco di arrivo non conosce quello del file.
    let n = 0;
    const crea = vi.fn(async (c: ImmobileInviato) => immobileFinto({ ...c, id: `server-${(n += 1)}` }));
    mostra([], { crea });
    const esportato = documento({ id: "origine-1", titolo: "Bilocale", ipotesi: {} });
    scegliFile(esportato);
    fireEvent.click(await screen.findByRole("button", { name: "Crea 1 immobile" }));
    await screen.findByText("Creati 1 di 1.");
    const creato = await crea.mock.results[0].value;
    cleanup();

    mostra([creato], { crea });
    scegliFile(esportato);
    expect(await screen.findByText("Saltati perché già presenti (1)")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Crea/ })).toBeNull();
  });

  it("una voce incerta che poi compare nell'elenco non chiede piu' di essere ritentata", async () => {
    const crea = vi.fn(async () => {
      throw new TypeError("rete assente");
    });
    const { rerender } = mostra([], { crea });
    scegliFile(documento(voce(1)));
    fireEvent.click(await screen.findByRole("button", { name: "Crea 1 immobile" }));
    await screen.findByText(/non ha confermato/);
    const arrivato = immobileFinto({ ipotesi: { registro: { id: "house_1" } } });
    rerender(<SezionePortafoglio immobili={[arrivato]} ruolo="membro" apri={vi.fn()} crea={crea} />);
    expect(screen.queryByText(/non ha confermato/)).toBeNull();
    expect(screen.getByText("Saltati perché già presenti (1)")).toBeTruthy();
  });
});
