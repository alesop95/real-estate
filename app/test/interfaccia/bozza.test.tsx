// @vitest-environment jsdom
//
// Le prove del ciclo della bozza, su un'area finta: valgono per tutte, perche' il ciclo e' uno.

import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it } from "vitest";

import type { Immobile, ImmobileInviato } from "../../src/condiviso/immobile";
import { useBozza } from "../../src/interfaccia/bozza";
import { CampoPercentuale } from "../../src/interfaccia/controlli";
import { conVerifica, schedaDa, versoInvio } from "../../src/sezioni/immobile/modello";

import { immobileFinto } from "./finti";

afterEach(cleanup);

/** Un'area con un campo di testo e una percentuale, e un server che risponde quando lo si dice. */
function monta(partenza: Immobile | null = immobileFinto({ titolo: "Prima", ipotesi: { q: 0.03 } })) {
  const inviati: ImmobileInviato[] = [];
  const volo = { concludi: (_e?: Error) => undefined as void };
  function Area() {
    const [immobile, setImmobile] = useState(partenza);
    const stato = useBozza(
      immobile,
      (i) => ({ titolo: i?.titolo ?? "", q: (i?.ipotesi.q as number) ?? 0 }),
      (b) => {
        const { id: _i, organizzazione: _o, creato_il: _c, aggiornato_il: _a, ...resto } = immobileFinto();
        return { ...resto, titolo: b.titolo.trim(), ipotesi: { q: b.q } };
      },
      (corpo) =>
        new Promise<Immobile>((ok, no) => {
          inviati.push(corpo);
          volo.concludi = (e) => {
            if (e) return no(e);
            const salvato = immobileFinto({ ...corpo, aggiornato_il: `2026-12-25T10:0${inviati.length}:00.000Z` });
            setImmobile(salvato);
            ok(salvato);
          };
        }),
    );
    return (
      <>
        <input
          aria-label="titolo"
          value={stato.bozza.titolo}
          onChange={(e) => {
            const titolo = e.target.value;
            stato.cambia((b) => ({ ...b, titolo }));
          }}
        />
        <CampoPercentuale etichetta="quota" minimo={-0.2} massimo={0.2} frazione={stato.bozza.q} cambia={(q) => stato.cambia((b) => ({ ...b, q }))} />
        <button type="button" onClick={() => void stato.salva()}>salva</button>
        <output>{[stato.modificata && "modificata", stato.salvataggio && "in volo", stato.messaggio, ...stato.errori].filter(Boolean).join("; ")}</output>
      </>
    );
  }
  render(<Area />);
  return { inviati, volo };
}

const campo = (nome: string) => screen.getByLabelText(nome) as HTMLInputElement;
const scrivi = (nome: string, value: string) => fireEvent.change(campo(nome), { target: { value } });
const salva = () => fireEvent.click(screen.getByRole("button", { name: "salva" }));
const stato = () => screen.getByRole("status").textContent ?? "";

it.each([
  ["su un immobile che esiste", undefined],
  ["alla prima creazione", null],
])("cio' che si scrive durante il salvataggio resta, %s, e il salvataggio dopo lo manda", async (_nome, partenza) => {
  const { inviati, volo } = monta(partenza);
  scrivi("titolo", "Inviata");
  salva();
  scrivi("titolo", "Inviata e continuata");
  await act(async () => volo.concludi());
  expect(campo("titolo").value).toBe("Inviata e continuata");
  expect(stato()).toMatch(/modificata/);
  salva();
  await act(async () => volo.concludi());
  expect(inviati.map((i) => i.titolo)).toEqual(["Inviata", "Inviata e continuata"]);
  expect(stato()).toMatch(/^Salvato il/);
});

it("senza battute nel frattempo la bozza riparte da cio' che il server ha accettato", async () => {
  const { volo } = monta();
  scrivi("titolo", "  Con spazi  ");
  salva();
  await act(async () => volo.concludi());
  expect(campo("titolo").value).toBe("Con spazi");
  expect(stato()).toMatch(/^Salvato il/);
});

it("un rifiuto lascia la bozza com'e'", async () => {
  const { volo } = monta();
  scrivi("titolo", "Rifiutata");
  salva();
  await act(async () => volo.concludi(new Error("no")));
  expect(campo("titolo").value).toBe("Rifiutata");
  expect(stato()).toBe("modificata; no");
});

it("una percentuale negativa si scrive tasto per tasto, e il valore segue il testo", async () => {
  const { inviati, volo } = monta();
  for (const parziale of ["", "-", "-1", "-1,", "-1,2", "-1,25"]) {
    scrivi("quota", parziale);
    expect(campo("quota").value).toBe(parziale);
  }
  salva();
  await act(async () => volo.concludi());
  expect(inviati[0].ipotesi).toEqual({ q: -0.0125 });
});

it.each(["", "-", "abc", "21"])("con la percentuale scritta %j non si salva niente, e lo dice", (scritto) => {
  const { inviati } = monta();
  scrivi("quota", scritto);
  expect(campo("quota").getAttribute("aria-invalid")).toBe("true");
  expect(stato()).toMatch(/modificata/);
  salva();
  expect(inviati).toHaveLength(0);
  expect(stato()).toMatch(/non si riesce a leggere/);
  scrivi("quota", "4");
  expect(stato()).toBe("modificata");
});

it("unendo il lavoro di un collega non mescola due particelle in una che non esiste", () => {
  const con = (foglio: string, particella: string, ora: string) =>
    immobileFinto({
      ipotesi: { catasto: { letta_il: "2026-12-25", particella: { foglio, particella } } },
      aggiornato_il: `2026-12-25T${ora}:00:00.000Z`,
    });
  const area = renderHook(
    ({ immobile }) =>
      useBozza(immobile, (i) => i!.ipotesi, (ipotesi) => ({ ...immobile, ipotesi }), async () => immobile),
    { initialProps: { immobile: con("12", "34", "08") } },
  );
  const mia = con("12", "99", "08").ipotesi;
  act(() => area.result.current.cambia(() => mia));
  area.rerender({ immobile: con("13", "34", "09") });
  expect(area.result.current.bozza).toEqual(mia);
});

it.each([
  ["lo stato", { stato: "fatto" }, { stato: "fatto", note: "chiesta al notaio" }],
  ["la nota", { note: "mia" }, { stato: "in corso", note: "mia" }],
] as const)("chi cambia solo %s di una verifica tiene il resto che un collega vi ha scritto intanto", (_nome, cambio, attesa) => {
  const area = renderHook(
    ({ immobile }) =>
      useBozza(immobile, (i) => schedaDa(i!), (scheda, i) => versoInvio(scheda, i!.ipotesi), async () => immobile),
    { initialProps: { immobile: immobileFinto() } },
  );
  act(() => area.result.current.cambia((s) => conVerifica(s, "v01", cambio)));
  const suo = immobileFinto({
    ipotesi: { verifiche: { v01: { stato: "in corso", note: "chiesta al notaio" } } },
    aggiornato_il: "2026-12-25T09:00:00.000Z",
  });
  area.rerender({ immobile: suo });
  expect(versoInvio(area.result.current.bozza, suo.ipotesi).ipotesi.verifiche).toEqual({ v01: attesa });
});

it("la versione nuova non si vede mai con la bozza vecchia: un clic li' in mezzo la rimanderebbe", async () => {
  let arriva: (i: Immobile) => void = () => undefined;
  function Area() {
    const [immobile, setImmobile] = useState(immobileFinto({ prezzo: 1 }));
    arriva = setImmobile;
    const { bozza } = useBozza(immobile, (i) => i!.prezzo, (prezzo) => ({ ...immobile, prezzo }), async () => immobile);
    return <output>{`${immobile.prezzo} ${bozza}`}</output>;
  }
  render(<Area />);
  const visti: string[] = [];
  // Guarda la pagina appena cambia, prima che React abbia finito il resto.
  const occhio = new MutationObserver(() => visti.push(stato()));
  occhio.observe(document.body, { subtree: true, childList: true, characterData: true });
  setTimeout(() => arriva(immobileFinto({ prezzo: 2, aggiornato_il: "2026-12-25T09:00:00.000Z" })));
  await waitFor(() => expect(stato()).toBe("2 2"));
  occhio.disconnect();
  expect(visti).toEqual(["2 2"]);
});

it("trattiene la chiusura della scheda solo finche' c'e' qualcosa da perdere", () => {
  const chiudi = () => {
    const evento = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(evento);
    return evento.defaultPrevented;
  };
  monta();
  expect(chiudi()).toBe(false);
  scrivi("titolo", "Altro");
  expect(chiudi()).toBe(true);
  scrivi("titolo", "Prima");
  expect(chiudi()).toBe(false);
  scrivi("titolo", "Altro");
  cleanup();
  expect(chiudi()).toBe(false);
});
