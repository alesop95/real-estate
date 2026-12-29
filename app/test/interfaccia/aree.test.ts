// I fogli che ogni area dichiara devono esistere: chi arriva dal workbook li cerca per nome.

import { readFileSync } from "node:fs";

import { expect, it } from "vitest";

import { AREE } from "../../src/interfaccia/aree";
import { REGIMI } from "../../src/motore/parametri.generati";

const generatore = readFileSync(new URL("../../../src/immobiliare/excel_builder.py", import.meta.url), "utf8");
const fogli = (chiave: string) => AREE.find((a) => a.chiave === chiave)!.fogli.split(", ");

it("ogni foglio nominato esiste nel generatore del workbook", () => {
  for (const { fogli } of AREE) {
    for (const foglio of fogli.split(", ")) expect(generatore).toContain(`create_sheet("${foglio}")`);
  }
});

it("la proiezione anno per anno sta in Decisione, e i regimi sono quelli del motore", () => {
  expect(fogli("decisione")).toContain("Cash flow");
  expect(fogli("reddito")).not.toContain("Cash flow");
  expect(REGIMI).toHaveLength(6);
  expect(AREE.find((a) => a.chiave === "reddito")!.descrizione).toMatch(/sei regimi/);
});
