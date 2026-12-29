// @vitest-environment jsdom
//
// Le prove del guscio: che cosa resta e che cosa deve sparire quando cambia l'organizzazione.
//
// Mostrare i dati di un'organizzazione sotto il nome di un'altra e' il difetto che l'intero impianto
// di autorizzazione esiste per impedire, e il browser puo' commetterlo da solo anche quando il
// server risponde sempre bene.

import { act, cleanup, configure, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { SchedaParticella } from "../../src/condiviso/catasto";
import type { Immobile, ImmobileInviato } from "../../src/condiviso/immobile";
import { Applicazione } from "../../src/interfaccia/applicazione";
import { creaCliente, ErroreApi, type Cliente, type Io } from "../../src/interfaccia/cliente";
import { immobileFinto } from "./finti";

// Il primo disegno monta tutta la pagina: con la macchina carica supera il secondo di attesa
// predefinito, e la prova cadrebbe per lentezza e non per un difetto.
configure({ asyncUtilTimeout: 10_000 });
vi.setConfig({ testTimeout: 30_000 });

afterEach(cleanup);

const DUE: Io["organizzazioni"] = [
  { id: "a", nome: "Archivio A", ruolo: "membro" },
  { id: "b", nome: "Archivio B", ruolo: "membro" },
];

function clienteFinto(sovrascrivi: Record<string, unknown> = {}) {
  const spie = {
    io: vi.fn(async (): Promise<Io> => ({ email: "io@a.invalid", livello: null, organizzazioni: DUE })),
    elencaImmobili: vi.fn(async (org: string) => [
      immobileFinto({ id: `casa-${org}`, organizzazione: org, titolo: `Casa di ${org}` }),
    ]),
    elencaOrganizzazioni: vi.fn(async () => []),
    ...sovrascrivi,
  };
  return { spie, cliente: spie as unknown as Cliente };
}

const area = (nome: string) => fireEvent.click(screen.getByRole("button", { name: nome }));
const passaA = (id: string) =>
  fireEvent.change(screen.getByLabelText("Organizzazione"), { target: { value: id } });

const prosegui = () => fireEvent.click(screen.getByRole("button", { name: "Prosegui senza salvare" }));
const titolo = () => screen.getByLabelText(/^titolo/i) as HTMLInputElement;

describe("una bozza non salvata", () => {
  const due = async (org: string) => [
    immobileFinto({ id: `casa-${org}`, organizzazione: org, titolo: `Casa di ${org}` }),
    immobileFinto({ id: `altra-${org}`, organizzazione: org, titolo: `Altra di ${org}` }),
  ];
  const nellElenco = (nome: string) => screen.getByRole("button", { name: new RegExp(`^${nome}`) });

  async function conModifiche(sovrascrivi = {}) {
    render(<Applicazione cliente={clienteFinto({ elencaImmobili: vi.fn(due), ...sovrascrivi }).cliente} />);
    await screen.findAllByText("Casa di a");
    fireEvent.click(nellElenco("Casa di a"));
    fireEvent.change(titolo(), { target: { value: "Cambiato" } });
  }

  it.each<[string, () => void]>([
    ["un altro immobile", () => fireEvent.click(nellElenco("Altra di a"))],
    ["un immobile nuovo", () => fireEvent.click(screen.getByRole("button", { name: "Nuovo" }))],
    ["un'altra area", () => area("Portafoglio")],
    ["l'amministrazione", () => area("Amministrazione")],
    ["un'altra organizzazione", () => passaA("b")],
  ])("prima di aprire %s chiede, e restando non perde niente", async (_nome, vai) => {
    await conModifiche({ elencaMembri: vi.fn(async () => []) });
    vai();
    expect(screen.getByRole("alertdialog").textContent).toMatch(/modifiche non salvate/);
    expect(titolo().value).toBe("Cambiato");
    fireEvent.click(screen.getByRole("button", { name: "Resta qui" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(titolo().value).toBe("Cambiato");
    vai();
    prosegui();
    await waitFor(() => expect(screen.queryByDisplayValue("Cambiato")).toBeNull());
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("la bozza di un immobile nuovo non passa a un'altra organizzazione", async () => {
    render(<Applicazione cliente={clienteFinto().cliente} />);
    await screen.findAllByText("Casa di a");
    fireEvent.click(screen.getByRole("button", { name: "Nuovo" }));
    fireEvent.change(titolo(), { target: { value: "Scritta in a" } });
    passaA("b");
    prosegui();
    await screen.findAllByText("Casa di b");
    expect(titolo().value).toBe("");
  });

  it("non chiede niente a chi non ha modificato, ne' a chi sceglie cio' che e' gia' aperto", async () => {
    await conModifiche();
    fireEvent.click(nellElenco("Casa di a"));
    area("Immobile");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    fireEvent.change(titolo(), { target: { value: "Casa di a" } });
    fireEvent.click(nellElenco("Altra di a"));
    expect(titolo().value).toBe("Altra di a");
  });

  it("se un collega ha salvato prima, unisce il suo lavoro, lo dice, e il secondo tentativo riesce", async () => {
    const suo = immobileFinto({
      id: "casa-a", organizzazione: "a", titolo: "Casa di a", prezzo: 99_000, aggiornato_il: "2026-12-25T09:00:00.000Z",
    });
    const richieste: { prezzo: number; titolo: string; aggiornato_il: string }[] = [];
    // Il cliente vero sopra un server finto: cosi' si prova anche che la versione parta davvero.
    const vero = creaCliente(async (_dove, opzioni) => {
      if (opzioni?.method !== "PUT") return Response.json(suo);
      const corpo = JSON.parse(String(opzioni.body));
      richieste.push(corpo);
      return corpo.aggiornato_il === suo.aggiornato_il
        ? Response.json({ ...suo, ...corpo, aggiornato_il: "2026-12-25T10:00:00.000Z" })
        : Response.json({ errore: "cambiato" }, { status: 409 });
    });
    await conModifiche({ aggiornaImmobile: vero.aggiornaImmobile, leggiImmobile: vero.leggiImmobile });
    fireEvent.click(screen.getByRole("button", { name: "Salva" }));
    await screen.findByText(/cambiato dopo che lo hai aperto/);
    expect(titolo().value).toBe("Cambiato");
    fireEvent.click(screen.getByRole("button", { name: "Salva" }));
    await screen.findByText(/^Salvato il/);
    expect(richieste.at(-1)).toMatchObject({ titolo: "Cambiato", prezzo: 99_000, aggiornato_il: suo.aggiornato_il });
  });

  it.each([
    ["se la rilettura cade", 409, () => Promise.reject(new TypeError("Failed to fetch")), /^Il server non ha risposto/],
    ["se il collega lo elimina intanto", 409, async () => new Response('{"errore":"immobile non trovato"}', { status: 404 }), /^immobile non trovato/],
    ["se il collega lo aveva gia' eliminato", 404, async () => Response.json({}), /^immobile non trovato/],
  ])("%s il conflitto non cancella la bozza, e si puo' riprovare", async (_nome, stato, rilettura, detto) => {
    let scritture = 0;
    const vero = creaCliente(async (_dove, opzioni) => {
      if (opzioni?.method !== "PUT") return rilettura();
      scritture += 1;
      return Response.json({ errore: stato === 404 ? "immobile non trovato" : "cambiato" }, { status: stato });
    });
    await conModifiche({ aggiornaImmobile: vero.aggiornaImmobile, leggiImmobile: vero.leggiImmobile });
    for (const volta of [1, 2]) {
      fireEvent.click(screen.getByRole("button", { name: "Salva" }));
      await screen.findByText(detto);
      await waitFor(() => expect(screen.getByRole("button", { name: "Salva" }).hasAttribute("disabled")).toBe(false));
      expect(scritture).toBe(volta);
      expect(titolo().value).toBe("Cambiato");
      expect(screen.getByText("modifiche non salvate")).toBeTruthy();
    }
  });

  it("se si era persa la risposta a una scrittura riuscita, riprovando non incolpa solo un collega", async () => {
    let salvato = immobileFinto({ id: "casa-a", organizzazione: "a", titolo: "Casa di a" });
    const vero = creaCliente(async (_dove, opzioni) => {
      if (opzioni?.method !== "PUT") return Response.json(salvato);
      const corpo = JSON.parse(String(opzioni.body));
      if (corpo.aggiornato_il !== salvato.aggiornato_il) return Response.json({ errore: "cambiato" }, { status: 409 });
      salvato = { ...salvato, ...corpo, aggiornato_il: "2026-12-25T10:00:00.000Z" };
      throw new TypeError("Failed to fetch");
    });
    await conModifiche({ aggiornaImmobile: vero.aggiornaImmobile, leggiImmobile: vero.leggiImmobile });
    fireEvent.click(screen.getByRole("button", { name: "Salva" }));
    await screen.findByText(/^Il server non ha risposto/);
    fireEvent.click(await screen.findByRole("button", { name: "Salva" }));
    await screen.findByText(/o di un tuo salvataggio rimasto senza risposta/);
    expect(titolo().value).toBe("Cambiato");
    expect(screen.queryByText("modifiche non salvate")).toBeNull();
  });

  it("con Esc la domanda si chiude come restando, e il fuoco torna da dove si veniva", async () => {
    await conModifiche();
    const voce = screen.getByRole("button", { name: "Portafoglio" });
    voce.focus();
    fireEvent.click(voce);
    expect(document.activeElement?.textContent).toBe("Resta qui");
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(titolo().value).toBe("Cambiato");
    expect(document.activeElement).toBe(voce);
  });

  it("chi ha aperto un altro immobile durante il salvataggio non viene riportato indietro", async () => {
    let concludi: (salvato: Immobile) => void = () => undefined;
    const aggiornaImmobile = vi.fn(() => new Promise<Immobile>((ok) => (concludi = ok)));
    await conModifiche({ aggiornaImmobile });
    fireEvent.click(screen.getByRole("button", { name: "Salva" }));
    fireEvent.click(nellElenco("Altra di a"));
    prosegui();
    await act(async () =>
      concludi(immobileFinto({ id: "casa-a", titolo: "Cambiato", aggiornato_il: "2026-12-25T10:00:00.000Z" })),
    );
    expect(titolo().value).toBe("Altra di a");
    expect(screen.queryByText(/^Salvato il/)).toBeNull();
  });
});

describe("una risposta che arriva quando si e' gia' altrove", () => {
  const scrivi = (campo: HTMLElement, value: string) => fireEvent.change(campo, { target: { value } });
  const apri = (nome: RegExp) => fireEvent.click(screen.getByRole("button", { name: nome }));

  it("in un'altra area non cancella cio' che vi si scrive, e vi porta cio' che ha salvato", async () => {
    let concludi: () => void = () => undefined;
    const aggiornaImmobile = vi.fn(
      (_org: string, id: string, corpo: ImmobileInviato) =>
        new Promise<Immobile>((ok) => {
          concludi = () => ok(immobileFinto({ ...corpo, id, aggiornato_il: "2026-12-25T10:00:00.000Z" }));
        }),
    );
    render(<Applicazione cliente={clienteFinto({ aggiornaImmobile }).cliente} />);
    await screen.findAllByText("Casa di a");
    apri(/^Casa di a/);
    area("Costo dell'operazione");
    scrivi(screen.getByLabelText("Importo richiesto alla banca"), "90000");
    apri(/^Salva$/);
    area("Finanziamento");
    prosegui();
    scrivi(screen.getByLabelText(/^Tasso annuo nominale/), "4,25");
    await act(async () => concludi());
    expect((screen.getByLabelText(/^Tasso annuo nominale/) as HTMLInputElement).value).toBe("4,25");
    expect(screen.getByText("modifiche non salvate")).toBeTruthy();
    apri(/^Salva$/);
    // L'importo salvato dall'altra area sta nella stessa sezione: non deve tornare quello di prima.
    expect(aggiornaImmobile.mock.lastCall?.[2].ipotesi.finanziamento).toMatchObject({
      importo: 90_000,
      tasso_annuo: 0.0425,
    });
  });

  it("un conflitto che arriva in un'altra area vi unisce il lavoro del collega", async () => {
    const suo = immobileFinto({
      id: "casa-a", titolo: "Casa di a", aggiornato_il: "2026-12-25T09:00:00.000Z",
      ipotesi: { finanziamento: { importo: 70_000, durata_anni: 12 } },
    });
    let rifiuta: () => void = () => undefined;
    const aggiornaImmobile = vi.fn(
      (_org: string, _id: string, _corpo: ImmobileInviato, _versione: string) =>
        new Promise<Immobile>((_ok, no) => (rifiuta = () => no(new ErroreApi(409, [], "cambiato")))),
    );
    render(<Applicazione cliente={clienteFinto({ aggiornaImmobile, leggiImmobile: async () => suo }).cliente} />);
    await screen.findAllByText("Casa di a");
    apri(/^Casa di a/);
    area("Costo dell'operazione");
    scrivi(screen.getByLabelText("Importo richiesto alla banca"), "90000");
    apri(/^Salva$/);
    area("Finanziamento");
    prosegui();
    scrivi(screen.getByLabelText(/^Tasso annuo nominale/), "4,25");
    await act(async () => rifiuta());
    expect((screen.getByLabelText(/^Tasso annuo nominale/) as HTMLInputElement).value).toBe("4,25");
    apri(/^Salva$/);
    const [, , corpo, versione] = aggiornaImmobile.mock.lastCall!;
    expect(versione).toBe(suo.aggiornato_il);
    expect(corpo.ipotesi.finanziamento).toMatchObject({ importo: 70_000, durata_anni: 12, tasso_annuo: 0.0425 });
  });

  it("una creazione non prende il posto dell'immobile nuovo che si sta scrivendo dopo", async () => {
    let concludi: (salvato: Immobile) => void = () => undefined;
    const creaImmobile = vi.fn(() => new Promise<Immobile>((ok) => (concludi = ok)));
    render(<Applicazione cliente={clienteFinto({ creaImmobile }).cliente} />);
    await screen.findAllByText("Casa di a");
    scrivi(titolo(), "Primo");
    scrivi(screen.getByLabelText(/^prezzo/i), "100000");
    apri(/^Crea immobile$/);
    apri(/^Casa di a/);
    prosegui();
    apri(/^Nuovo$/);
    scrivi(titolo(), "Secondo");
    await act(async () => concludi(immobileFinto({ id: "primo", titolo: "Primo" })));
    expect(titolo().value).toBe("Secondo");
    expect(screen.getByRole("button", { name: /^Primo/ })).toBeTruthy();
  });

  it("un'eliminazione non chiude l'immobile aperto nel frattempo", async () => {
    let concludi: () => void = () => undefined;
    const { cliente } = clienteFinto({
      io: async () => ({ email: "io@a.invalid", livello: null, organizzazioni: [{ ...DUE[0], ruolo: "amministratore" }] }),
      elencaImmobili: async () => [immobileFinto({ id: "x", titolo: "Casa X" }), immobileFinto({ id: "y", titolo: "Casa Y" })],
      rimuoviImmobile: () => new Promise<void>((ok) => (concludi = ok)),
    });
    render(<Applicazione cliente={cliente} />);
    await screen.findByText("Casa X");
    apri(/^Casa X/);
    apri(/^Elimina/);
    apri(/^Confermi/);
    apri(/^Casa Y/);
    scrivi(titolo(), "Casa Y, piano terra");
    await act(async () => concludi());
    expect(screen.queryByRole("button", { name: /^Casa X/ })).toBeNull();
    expect(titolo().value).toBe("Casa Y, piano terra");
  });

  it("i dati di una particella non finiscono sull'immobile aperto nel frattempo", async () => {
    const particella = {
      fid: "1", riferimento: "", comune: "Prova", provincia: "XX", foglio: "12", particella: "34", superficie_mq: null,
    };
    let concludi: () => void = () => undefined;
    const due = async () => [immobileFinto({ id: "x", titolo: "Casa X" }), immobileFinto({ id: "y", titolo: "Casa Y" })];
    const { cliente } = clienteFinto({
      elencaImmobili: due,
      cercaParticelle: async () => [particella],
      leggiParticella: () =>
        new Promise<SchedaParticella>((ok) => {
          concludi = () =>
            ok({ particella, rischio: null, valori: null, andamento: [], fonti: [], letta_il: "2026-12-25T10:00:00.000Z" });
        }),
    });
    render(<Applicazione cliente={cliente} />);
    await screen.findByText("Casa X");
    apri(/^Casa X/);
    scrivi(screen.getByLabelText("Foglio"), "12");
    scrivi(screen.getByLabelText("Particella"), "34");
    apri(/^Cerca particella$/);
    fireEvent.click(await screen.findByRole("button", { name: /particella 34/ }));
    apri(/^Casa Y/);
    await act(async () => concludi());
    expect(titolo().value).toBe("Casa Y");
    expect(screen.queryByText("foglio 12, particella 34")).toBeNull();
    expect(screen.queryByText("modifiche non salvate")).toBeNull();
  });
});

describe("l'elenco e il menu delle aree", () => {
  it.each(["Portafoglio", "Costo dell'operazione"])("da %s il pulsante Nuovo porta alla scheda vuota", async (da) => {
    render(<Applicazione cliente={clienteFinto().cliente} />);
    await screen.findAllByText("Casa di a");
    for (const aperto of [false, true]) {
      if (aperto) fireEvent.click(screen.getByRole("button", { name: /^Casa di a.*da valutare$/ }));
      area(da);
      area("Nuovo");
      expect(screen.getByRole("heading", { name: "Nuovo immobile" })).toBeTruthy();
      expect(titolo().value).toBe("");
    }
  });

  it("dice quale area e quale immobile sono aperti anche a chi non vede il colore", async () => {
    render(<Applicazione cliente={clienteFinto().cliente} />);
    await screen.findAllByText("Casa di a");
    fireEvent.click(screen.getByRole("button", { name: /^Casa di a/ }));
    area("Messa a reddito");
    const correnti = Array.from(document.querySelectorAll("[aria-current]")).map((e) => e.textContent);
    expect(correnti).toEqual(["Messa a reddito", expect.stringMatching(/^Casa di a/)]);
  });

  it("a un lettore con l'archivio vuoto non propone di creare", async () => {
    const io = async () => ({ email: "io@a.invalid", livello: null, organizzazioni: [{ ...DUE[0], ruolo: "lettore" }] });
    render(<Applicazione cliente={clienteFinto({ io, elencaImmobili: async () => [] }).cliente} />);
    expect((await screen.findByText(/^Nessun immobile in questa/)).textContent).toMatch(/chiedi a un collega/);
    expect(screen.queryByLabelText(/^titolo/i)).toBeNull();
  });
});

describe("chi amministra e cambia se stesso", () => {
  const amministratore = { ...DUE[0], ruolo: "amministratore" as const };
  const MEMBRI = [{ email: "io@a.invalid", ruolo: "amministratore", aggiunto_il: "2026-01-01T00:00:00.000Z" }];
  const poi = (organizzazioni: Io["organizzazioni"]) =>
    vi
      .fn<() => Promise<Io>>()
      .mockResolvedValueOnce({ email: "io@a.invalid", livello: null, organizzazioni: [amministratore] })
      .mockResolvedValue({ email: "io@a.invalid", livello: null, organizzazioni });

  it("messo in sola lettura, perde subito i comandi e legge la conferma", async () => {
    const io = poi([{ ...amministratore, ruolo: "lettore" }]);
    const altri = { elencaMembri: async () => MEMBRI, scriviMembro: async () => MEMBRI };
    render(<Applicazione cliente={clienteFinto({ io, ...altri }).cliente} />);
    await screen.findAllByText("Casa di a");
    area("Amministrazione");
    fireEvent.change(await screen.findByLabelText("Ruolo di io@a.invalid"), { target: { value: "lettore" } });
    await screen.findByText(/io@a.invalid - sola lettura/);
    expect(screen.queryByLabelText("Ruolo di io@a.invalid")).toBeNull();
    expect(screen.getByText("Ruolo di io@a.invalid aggiornato.")).toBeTruthy();
  });

  it("revocato, non vede piu' gli immobili dell'organizzazione", async () => {
    const altri = { elencaMembri: async () => MEMBRI, rimuoviMembro: async () => [] };
    render(<Applicazione cliente={clienteFinto({ io: poi([]), ...altri }).cliente} />);
    await screen.findAllByText("Casa di a");
    area("Amministrazione");
    fireEvent.click(await screen.findByLabelText("Revoca io@a.invalid"));
    fireEvent.click(screen.getByRole("button", { name: "Confermi la revoca?" }));
    expect(await screen.findByText(/non appartieni ancora a nessuna organizzazione/)).toBeTruthy();
    expect(screen.queryByText("Casa di a")).toBeNull();
  });
});

describe("il cambio di organizzazione", () => {
  it("mostra solo il nuovo archivio e lascia nell'area in cui si era", async () => {
    render(<Applicazione cliente={clienteFinto().cliente} />);
    expect((await screen.findAllByText("Casa di a")).length).toBeGreaterThan(0);
    area("Portafoglio");
    passaA("b");
    expect((await screen.findAllByText("Casa di b")).length).toBeGreaterThan(0);
    expect(screen.queryAllByText("Casa di a")).toHaveLength(0);
    expect(screen.getByRole("heading", { name: /portafoglio/i })).toBeTruthy();
  });

  it("una creazione che finisce dopo il cambio non compare nell'altro archivio", async () => {
    let concludi: (salvato: Immobile) => void = () => undefined;
    const creaImmobile = vi.fn(() => new Promise<Immobile>((ok) => (concludi = ok)));
    render(<Applicazione cliente={clienteFinto({ creaImmobile }).cliente} />);
    await screen.findAllByText("Casa di a");
    fireEvent.change(screen.getByLabelText(/^titolo/i), { target: { value: "In volo" } });
    fireEvent.change(screen.getByLabelText(/^prezzo/i), { target: { value: "100000" } });
    fireEvent.click(screen.getByRole("button", { name: /^(salva|crea|aggiungi)/i }));
    await waitFor(() => expect(creaImmobile).toHaveBeenCalledTimes(1));
    passaA("b");
    prosegui();
    await screen.findAllByText("Casa di b");
    await act(async () => concludi(immobileFinto({ id: "volo", organizzazione: "a", titolo: "In volo" })));
    expect(screen.queryAllByText("In volo")).toHaveLength(0);
  });
});

describe("il portafoglio senza elenco", () => {
  it("non si dichiara vuoto e non offre di importare se l'elenco non e' arrivato", async () => {
    const elencaImmobili = vi.fn(async () => {
      throw new Error("servizio non disponibile");
    });
    render(<Applicazione cliente={clienteFinto({ elencaImmobili }).cliente} />);
    await screen.findByText(/servizio non disponibile/);
    area("Portafoglio");
    expect(screen.getByText(/che non è arrivato/)).toBeTruthy();
    expect(screen.queryByText(/non c'è ancora nessun immobile/i)).toBeNull();
  });
});

describe("chi ha un livello di piattaforma e nessuna organizzazione", () => {
  it.each(["supporto", "superamministratore"] as const)("da %s non legge di un ruolo che non ha", async (livello) => {
    const { spie, cliente } = clienteFinto({ io: vi.fn(async () => ({ email: "io@a.invalid", livello, organizzazioni: [] })) });
    render(<Applicazione cliente={cliente} />);
    await screen.findByRole("button", { name: "Immobile" });
    for (const nome of ["Immobile", "Costo dell'operazione", "Finanziamento", "Messa a reddito", "Decisione", "Portafoglio"]) {
      area(nome);
      expect(screen.getByText(/Non fai parte di nessuna organizzazione/)).toBeTruthy();
      expect(document.body.textContent).not.toMatch(/sola lettura|chiedi a un collega/);
    }
    expect(spie.elencaImmobili).not.toHaveBeenCalled();
  });
});

describe("il primo superamministratore", () => {
  it("dopo aver creato la sua organizzazione ci si trova dentro senza ricaricare", async () => {
    const io = vi
      .fn<() => Promise<Io>>()
      .mockResolvedValueOnce({ email: "io@a.invalid", livello: "superamministratore", organizzazioni: [] })
      .mockResolvedValue({
        email: "io@a.invalid",
        livello: "superamministratore",
        organizzazioni: [{ id: "a", nome: "Archivio A", ruolo: "amministratore" }],
      });
    const creaOrganizzazione = vi.fn(async () => []);
    const elencaMembri = vi.fn(async () => []);
    render(<Applicazione cliente={clienteFinto({ io, creaOrganizzazione, elencaMembri }).cliente} />);
    expect(await screen.findByText("nessuna organizzazione")).toBeTruthy();
    await screen.findByRole("button", { name: "Crea" });
    for (const campo of Array.from(document.querySelectorAll<HTMLInputElement>("fieldset input"))) {
      fireEvent.change(campo, { target: { value: campo.type === "email" ? "io@a.invalid" : "archivio-a" } });
    }
    fireEvent.click(screen.getByRole("button", { name: "Crea" }));
    expect(await screen.findByText("Archivio A")).toBeTruthy();
    expect(io).toHaveBeenCalledTimes(2);
    // Resta dov'era: l'area non cambia da sola perche' e' arrivata la prima appartenenza.
    expect(screen.getByRole("heading", { name: "Organizzazioni" })).toBeTruthy();
  });
});
