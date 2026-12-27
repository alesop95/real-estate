// Le prove della scrittura dei numeri dove una forma sbagliata direbbe una cosa falsa.

import { describe, expect, it } from "vitest";

import { conArticolo, percentualeConSoglie, rapporto } from "../../src/interfaccia/formato";

describe("un numero vicino a una soglia", () => {
  it("prende i decimali che servono a stare dalla propria parte, e non di piu'", () => {
    expect(rapporto(0.998, 1)).toBe("0,998");
    expect(rapporto(0.9996, 1)).toBe("0,9996");
    expect(rapporto(1.004, 1)).toBe("1,004");
    // toFixed scrive 0,99 e la forma italiana 1,00: decide quella che si legge.
    expect(rapporto(0.995, 1)).toBe("0,995");
    expect(percentualeConSoglie(0.7995, 0.8)).toBe("79,95%");
    expect([rapporto(1, 1), rapporto(0.99, 1), rapporto(1.256, 1)]).toEqual(["1,00", "0,99", "1,26"]);
    expect(rapporto(Number.POSITIVE_INFINITY, 1)).toBe("-");
  });

  it("vale anche per le percentuali, con piu' soglie", () => {
    expect(percentualeConSoglie(0.8004, 0.8, 0.95)).toBe("80,04%");
    expect(percentualeConSoglie(0.9496, 0.8, 0.95)).toBe("94,96%");
    expect(percentualeConSoglie(0.8, 0.8, 0.95)).toBe("80,0%");
    expect(percentualeConSoglie(0.6667, 0.8, 0.95)).toBe("66,7%");
  });

  it("il resto di una divisione non e' un superamento", () => {
    expect(rapporto(1 - 1e-13, 1)).toBe("1,00");
  });
});

it("la preposizione segue la pronuncia del numero", () => {
  expect([0.08, 0.8, 0.11, 0.01].map((v) => conArticolo("il", v))).toEqual(["l'8,0%", "l'80,0%", "l'11,0%", "l'1,0%"]);
  expect([0.03, 0.18, 0.1, 1].map((v) => conArticolo("il", v))).toEqual(["il 3,0%", "il 18,0%", "il 10,0%", "il 100,0%"]);
  expect(["il", "del", "al"].map((p) => conArticolo(p as "il", 0.005))).toEqual(["lo 0,5%", "dello 0,5%", "allo 0,5%"]);
});
