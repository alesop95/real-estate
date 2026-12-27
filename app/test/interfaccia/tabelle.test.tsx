// @vitest-environment jsdom
//
// Ogni riga di ogni tabella ha la propria intestazione: chi ascolta la pagina deve sapere di che
// cosa e' il numero che sente. La regola di stile la tiene uguale alle altre celle a vederla.

import { cleanup, render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { readFileSync } from "node:fs";
import { afterEach, expect, it } from "vitest";

import { SEZIONE } from "../../src/condiviso/ipotesi";
import type { Cliente } from "../../src/interfaccia/cliente";
import { SezioneAmministrazione } from "../../src/sezioni/amministrazione/sezione";
import { SezioneDecisione } from "../../src/sezioni/decisione/sezione";
import { SezioneFinanziamento } from "../../src/sezioni/finanziamento/sezione";
import { SezionePortafoglio } from "../../src/sezioni/portafoglio/sezione";
import { SezioneReddito } from "../../src/sezioni/reddito/sezione";

import { immobileFinto, salvataggioFinto } from "./finti";

afterEach(cleanup);

const immobile = immobileFinto({
  ipotesi: {
    [SEZIONE.gestione]: { canone_mensile: 750 },
    [SEZIONE.finanziamento]: { importo: 120_000, tasso_annuo: 0.032, durata_anni: 25 },
    [SEZIONE.simulatore]: { versamento_mensile: 100, gradini: [{ dal_mese: 13, variazione: 0.01 }] },
  },
});
const comuni = { immobile, ruolo: "membro" as const, salva: salvataggioFinto(immobile).salva, rimuovi: null };
const cliente = {
  elencaMembri: async () => [{ email: "io@a.invalid", ruolo: "membro", aggiunto_il: "2026-01-01T00:00:00.000Z" }],
  elencaOrganizzazioni: async () => [
    { id: "a", nome: "Archivio A", creata_il: "2026-01-01T00:00:00.000Z", membri: 1, amministratori: 1 },
  ],
} as unknown as Cliente;

it.each<[string, number, ReactElement]>([
  ["finanziamento", 3, <SezioneFinanziamento {...comuni} />],
  ["reddito", 2, <SezioneReddito {...comuni} />],
  ["decisione", 5, <SezioneDecisione {...comuni} />],
  ["portafoglio", 1, <SezionePortafoglio immobili={[immobile]} ruolo="membro" apri={() => undefined} crea={comuni.salva} />],
  [
    "amministrazione",
    2,
    <SezioneAmministrazione cliente={cliente} organizzazione="a" ruolo="amministratore" livello="superamministratore" cambiate={async () => undefined} />,
  ],
])("%s: ogni riga e ogni colonna ha un'intestazione", async (_nome, minime, area) => {
  render(area);
  const tabelle = await screen.findAllByRole("table");
  expect(tabelle.length).toBeGreaterThanOrEqual(minime);
  for (const riga of Array.from(document.querySelectorAll("tbody tr"))) {
    expect(riga.querySelectorAll('th[scope="row"]'), riga.textContent ?? "").toHaveLength(1);
  }
  for (const cella of Array.from(document.querySelectorAll("thead tr > *"))) {
    expect(cella.getAttribute("scope")).toBe("col");
    expect(cella.textContent).not.toBe("");
  }
});

it("lo stile toglie alle intestazioni di riga la misura di quelle di colonna", () => {
  const stile = readFileSync("src/interfaccia/stile.css", "utf8");
  for (const tabella of ["numerica", "membri"]) {
    const regola = stile.match(new RegExp(`table\\.${tabella} tbody th \\{([^}]+)\\}`))?.[1] ?? "";
    expect(regola).toMatch(/font-size: inherit/);
    expect(regola).toMatch(/font-weight: 400/);
  }
});
