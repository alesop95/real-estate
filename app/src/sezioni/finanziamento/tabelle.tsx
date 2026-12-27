// Le due tabelle dell'area: il confronto fra i piani, e il piano di ammortamento.

import { memo, useMemo, useState } from "react";

import { euro, euroPreciso } from "../../interfaccia/formato";
import type { RataSimulata } from "../../motore/tipi";

import { durata, tasso } from "./formato";
import { perAnno } from "./modello";
import type { ConfrontoPiani, Piano } from "./tipi";

const segno = (valore: number) => (valore > 0 ? "positivo" : valore < 0 ? "negativo" : undefined);

export function TabellaConfronto({ confronto }: { confronto: ConfrontoPiani }) {
  const { base, simulato, interessiRisparmiati, mesiRisparmiati } = confronto;
  // Un piano troncato ha pagato almeno questo: scriverlo come totale lo farebbe sembrare finito.
  const troncabile = (valore: number) => `${simulato.siChiude ? "" : "oltre "}${euro(valore)}`;
  return (
    <>
      {!simulato.siChiude && (
        <p className="avviso" role="status">
          Con queste ipotesi il debito non si estingue: dopo {durata(simulato.mesiEffettivi)} restano ancora{" "}
          {euro(simulato.debitoFinale)}. I totali qui sotto si fermano a quel mese e quelli veri sono più alti.
          Succede quando il tasso sale e la rata resta ferma: con l'effetto che ricalcola la rata il piano si
          chiude alla scadenza, e si vede quanto diventa alta la rata.
        </p>
      )}
      <div className="tabella-scorrevole">
        <table className="numerica">
          <caption>Il piano base e quello simulato</caption>
          <thead>
            <tr>
              <th scope="col">Voce</th>
              <th scope="col">Piano base</th>
              <th scope="col">Piano simulato</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Rata di partenza</th>
              <td>{euroPreciso(base.rataIniziale)}</td>
              <td>{euroPreciso(simulato.rate[0].rata)}</td>
            </tr>
            <tr>
              <th scope="row">Rata più alta</th>
              <td>{euroPreciso(base.rataMassima)}</td>
              <td>{euroPreciso(simulato.rataMassima)}</td>
            </tr>
            <tr>
              <th scope="row">Esborso più alto in un mese, versamenti compresi</th>
              <td>{euroPreciso(base.massimoEsborso)}</td>
              <td>{euroPreciso(simulato.massimoEsborso)}</td>
            </tr>
            <tr>
              <th scope="row">Interessi totali</th>
              <td>{euro(base.interessiTotali)}</td>
              <td>{troncabile(simulato.interessiTotali)}</td>
            </tr>
            <tr>
              <th scope="row">Totale pagato</th>
              <td>{euro(base.totalePagato)}</td>
              <td>{troncabile(simulato.totalePagato)}</td>
            </tr>
            <tr>
              <th scope="row">Durata</th>
              <td>{durata(base.mesiEffettivi)}</td>
              <td>{simulato.siChiude ? durata(simulato.mesiEffettivi) : "non si chiude"}</td>
            </tr>
            {interessiRisparmiati !== null && mesiRisparmiati !== null && (
              <>
                <tr className="scelta">
                  <th scope="row">{interessiRisparmiati < 0 ? "Interessi in più" : "Interessi risparmiati"}</th>
                  <td />
                  <td className={segno(interessiRisparmiati)}>{euro(Math.abs(interessiRisparmiati))}</td>
                </tr>
                <tr className="scelta">
                  <th scope="row">{mesiRisparmiati < 0 ? "Tempo in più" : "Tempo risparmiato"}</th>
                  <td />
                  <td className={segno(mesiRisparmiati)}>
                    {mesiRisparmiati === 0 ? "nessuno" : durata(Math.abs(mesiRisparmiati))}
                  </td>
                </tr>
              </>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

export function TabellaPiano({ piano }: { piano: Piano }) {
  const anni = useMemo(() => perAnno(piano.rate), [piano.rate]);
  const conVersamenti = anni.some((a) => a.versamentiExtra > 0);
  return (
    <>
      <div className="tabella-scorrevole">
        <table className="numerica">
          <caption>{piano.nome}, anno per anno</caption>
          <thead>
            <tr>
              <th scope="col">Anno di piano</th>
              <th scope="col">Rate</th>
              {conVersamenti && <th scope="col">Versamenti anticipati</th>}
              <th scope="col">di cui interessi</th>
              <th scope="col">di cui capitale</th>
              <th scope="col">Debito a fine anno</th>
            </tr>
          </thead>
          <tbody>
            {anni.map((a) => (
              <tr key={a.anno}>
                <th scope="row">{a.anno}</th>
                <td>{euro(a.rate)}</td>
                {conVersamenti && <td>{euro(a.versamentiExtra)}</td>}
                <td>{euro(a.interessi)}</td>
                <td className={a.quotaCapitale < 0 ? "negativo" : undefined}>{euro(a.quotaCapitale)}</td>
                <td>{euro(a.debitoResiduo)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <PianoMensile nome={piano.nome} rate={piano.rate} conVersamenti={conVersamenti} />
    </>
  );
}

/** Le righe si costruiscono solo ad approfondimento aperto: sono centinaia, e cambiano a ogni cifra. */
function PianoMensile({ nome, rate, conVersamenti }: ProprietaMensile) {
  const [aperto, setAperto] = useState(false);
  return (
    <details onToggle={(e) => setAperto(e.currentTarget.open)}>
      <summary>Mese per mese ({rate.length} rate)</summary>
      {aperto && <RigheMensili nome={nome} rate={rate} conVersamenti={conVersamenti} />}
    </details>
  );
}

interface ProprietaMensile {
  nome: string;
  rate: readonly RataSimulata[];
  conVersamenti: boolean;
}

const RigheMensili = memo(function RigheMensili({ nome, rate, conVersamenti }: ProprietaMensile) {
  return (
    <div className="tabella-scorrevole">
      <table className="numerica">
        <caption>{nome}, mese per mese</caption>
        <thead>
          <tr>
            <th scope="col">Mese</th>
            <th scope="col">Tasso</th>
            <th scope="col">Rata</th>
            {conVersamenti && <th scope="col">Versamento anticipato</th>}
            <th scope="col">di cui interessi</th>
            <th scope="col">di cui capitale</th>
            <th scope="col">Debito residuo</th>
          </tr>
        </thead>
        <tbody>
          {rate.map((r) => (
            <tr key={r.mese}>
              <th scope="row">{r.mese}</th>
              <td>{tasso(r.tassoAnnuo)}</td>
              <td>{euroPreciso(r.rata)}</td>
              {conVersamenti && <td>{euroPreciso(r.versamentoExtra)}</td>}
              <td>{euroPreciso(r.interessi)}</td>
              <td className={r.quotaCapitale < 0 ? "negativo" : undefined}>{euroPreciso(r.quotaCapitale)}</td>
              <td>{euroPreciso(r.debitoResiduo)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
});
