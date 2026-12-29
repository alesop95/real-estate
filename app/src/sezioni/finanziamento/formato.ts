// Le forme che servono solo qui.

const TASSO = new Intl.NumberFormat("it-IT", {
  style: "percent",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Un tasso con due decimali: con uno solo, 3,25% e 3,30% si leggerebbero uguali. */
export function tasso(frazione: number): string {
  return Number.isFinite(frazione) ? TASSO.format(frazione) : "-";
}

/** Un numero di mesi come lo direbbe una persona: "24 anni e 3 mesi". */
export function durata(mesi: number): string {
  const anni = Math.floor(mesi / 12);
  const resto = mesi % 12;
  const parti: string[] = [];
  if (anni > 0) parti.push(anni === 1 ? "1 anno" : `${anni} anni`);
  if (resto > 0 || anni === 0) parti.push(resto === 1 ? "1 mese" : `${resto} mesi`);
  return parti.join(" e ");
}
