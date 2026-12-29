// L'area della decisione: gli indicatori insieme, il prezzo a cui tornano, e quanto sono incerti.
//
// Nel workbook corrisponde ai fogli Cruscotto, Cash flow, Metriche, Scenari, Rischio e Confronto
// affitto. Non dice mai "compra": mostra soglie e fatti, compreso quante verifiche mancano, e la
// decisione resta a chi legge.
//
// Due scelte riguardano la digitazione. I numeri seguono l'ultima bozza valida, cosi' che un campo
// a meta' non faccia comparire valori assurdi; e la simulazione segue quella bozza in differita,
// cosi' che mille scenari non si mettano fra un tasto e l'altro.

import { memo, useDeferredValue, useMemo, useRef, type ReactNode } from "react";

import type { Immobile } from "../../condiviso/immobile";
import { ruoloSufficiente } from "../../condiviso/ruoli";
import { useBozza } from "../../interfaccia/bozza";
import {
  Azioni,
  CampoNumero,
  CampoPercentuale,
  Errori,
  Interruttore,
  SenzaImmobile,
  Voce,
} from "../../interfaccia/controlli";
import { conArticolo, euro, percentuale, percentualeConSoglie, rapporto } from "../../interfaccia/formato";
import type { ProprietaSezione } from "../../interfaccia/sezione";
import { estrazioniDaSeme, SCOSTAMENTO_TORNADO, type Distribuzione } from "../../motore/rischio";

import { GRUPPI, type Campo } from "./campi";
import {
  avvisiIndicatori,
  compraOAffitta,
  ESTRAZIONI,
  indicatori,
  ingressiDa,
  prezzoObiettivo,
  problemi,
  proiezione,
  righePrezzo,
  rischioDi,
  schedaDa,
  SEME,
  treScenari,
  verificheAperte,
  versoInvio,
} from "./modello";
import type { Indicatore, Ingressi, SchedaDecisione } from "./tipi";

const DECIMALE = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 1 });

const inAnni = (v: number) => (v === 1 ? "1 anno" : `${DECIMALE.format(v)} anni`);
const segno = (v: number) => (v < 0 ? "negativo" : v > 0 ? "positivo" : undefined);
const conSegno = (v: number) => `${v > 0 ? "+" : ""}${percentuale(v)}`;

export function SezioneDecisione({ immobile, ruolo, salva }: ProprietaSezione) {
  if (!immobile) {
    return (
      <SenzaImmobile titolo="Decisione" ruolo={ruolo}>
        Senza un immobile non c'è niente su cui ragionare.
      </SenzaImmobile>
    );
  }
  // La chiave rimonta l'area a ogni immobile: l'ultima bozza valida di uno non deve mai fare da
  // riserva ai numeri di un altro.
  return <DecisioneAperta key={immobile.id} immobile={immobile} ruolo={ruolo} salva={salva} />;
}

function DecisioneAperta({
  immobile,
  ruolo,
  salva,
}: Pick<ProprietaSezione, "ruolo" | "salva"> & { immobile: Immobile }) {
  const stato = useBozza<SchedaDecisione>(
    immobile,
    (i) => schedaDa(i ?? immobile),
    (scheda, i) => versoInvio(scheda, i ?? immobile),
    salva,
  );
  const scheda = stato.bozza;
  const puoScrivere = ruoloSufficiente(ruolo, "membro");

  const daCorreggere = problemi(scheda);
  const ultimaValida = useRef<SchedaDecisione | null>(null);
  if (daCorreggere.length === 0) ultimaValida.current = scheda;
  const valida = ultimaValida.current;
  const ingressi = useMemo(() => valida && ingressiDa(valida, immobile), [valida, immobile]);

  return (
    <section className="scheda">
      <header>
        <h2>Decisione</h2>
        <p className="fascia">
          Qui si mettono insieme costo, mutuo e reddito e si aggiunge ciò che nessuno conosce: il
          futuro. I numeri valgono quanto le ipotesi che scrivi, e servono a capire quali contano.
          Questa pagina non dice se comprare.
        </p>
      </header>

      <Errori errori={daCorreggere} />
      {daCorreggere.length > 0 && (
        <p className="avviso">
          {ingressi
            ? "I numeri qui sotto sono quelli dell'ultima versione valida delle ipotesi."
            : "I numeri compaiono quando le ipotesi sono tutte valide."}
        </p>
      )}
      {!puoScrivere && (
        <p className="avviso">
          Il tuo ruolo in questa organizzazione è di sola lettura: puoi consultare, non modificare.
        </p>
      )}

      <Verifiche immobile={immobile} />

      <div className="griglia">
        {GRUPPI.map(({ titolo, campi }) => (
          <fieldset key={titolo} disabled={!puoScrivere}>
            <legend>{titolo}</legend>
            {campi.map((c) => (
              <CampoIpotesi
                key={c.chiave}
                campo={c}
                valore={scheda[c.chiave]}
                cambia={(v) => stato.cambia((s) => ({ ...s, [c.chiave]: v }))}
              />
            ))}
            {campi.some((c) => c.chiave === "canone_alternativo_mensile") && (
              <Interruttore
                etichetta="Sarà la mia abitazione principale"
                valore={scheda.abitazione_principale}
                cambia={(v) => stato.cambia((s) => ({ ...s, abitazione_principale: v }))}
              />
            )}
          </fieldset>
        ))}
      </div>

      <Azioni
        puoScrivere={puoScrivere && daCorreggere.length === 0}
        stato={stato}
      />

      {ingressi && <Risultati ingressi={ingressi} />}
    </section>
  );
}

function CampoIpotesi({
  campo,
  valore,
  cambia,
}: {
  campo: Campo;
  valore: number;
  cambia: (v: number) => void;
}) {
  const { etichetta, nota, minimo, massimo } = campo;
  const comuni = { etichetta, nota, minimo, massimo, cambia };
  return campo.percentuale ? (
    <CampoPercentuale {...comuni} frazione={valore} />
  ) : (
    <CampoNumero {...comuni} valore={valore} passo={campo.passo} />
  );
}

function Verifiche({ immobile }: { immobile: Immobile }) {
  const v = useMemo(() => verificheAperte(immobile), [immobile]);
  if (v.primaDellAcquisto + v.perAffittare === 0) {
    return <p className="conferma">Non risultano verifiche aperte su questo immobile.</p>;
  }
  if (v.primaDellAcquisto === 0) {
    return (
      <p className="avviso">
        Nessuna verifica aperta prima dell'acquisto. Per affittare ne{" "}
        {v.perAffittare === 1 ? "resta 1" : `restano ${v.perAffittare}`}, nell'area Immobile.
      </p>
    );
  }
  return (
    <div className="avviso">
      <strong>
        {v.primaDellAcquisto === 1
          ? "1 verifica ancora aperta prima dell'acquisto"
          : `${v.primaDellAcquisto} verifiche ancora aperte prima dell'acquisto`}
      </strong>
      {v.perAffittare > 0 && `, più ${v.perAffittare} solo per affittare`}. Un rendimento
      buono non compensa un immobile che non si può vendere o finanziare: si chiudono nell'area
      Immobile. Per fase: {v.perFase.map((f) => `${f.fase.toLowerCase()} ${f.aperte}`).join(", ")}.
    </div>
  );
}

function scrivi({ valore, forma, motivo }: Indicatore): string {
  if (valore === null) return motivo;
  if (forma === "euro") return euro(valore);
  if (forma === "percentuale") return percentuale(valore);
  return forma === "anni" ? inAnni(valore) : rapporto(valore, 1);
}

function Avvisi({ testi }: { testi: readonly string[] }) {
  return testi.map((t) => (
    <p key={t} className="avviso">
      {t}
    </p>
  ));
}

function Indicatori({ ingressi }: { ingressi: Ingressi }) {
  return (
    <div className="numeri">
      <dl>
        {indicatori(ingressi).map((i) => (
          <Riga key={i.nome} indicatore={i} />
        ))}
      </dl>
      <Avvisi testi={avvisiIndicatori(ingressi)} />
    </div>
  );
}

function Riga({ indicatore: i }: { indicatore: Indicatore }) {
  return (
    <>
      <dt>
        {i.nome}
        <small>{i.significato}</small>
      </dt>
      <dd className={i.segno}>{scrivi(i)}</dd>
    </>
  );
}

// ---------------------------------------------------------------------------
// I risultati estesi
// ---------------------------------------------------------------------------

function Blocco({
  titolo,
  manca = [],
  children,
}: {
  titolo: string;
  manca?: readonly string[];
  children: ReactNode;
}) {
  return (
    <section className="approfondimento">
      <h3>{titolo}</h3>
      {manca.length > 0 ? (
        <p className="avviso">Non si può calcolare. Manca: {manca.join(", ")}.</p>
      ) : (
        children
      )}
    </section>
  );
}

const Risultati = memo(function Risultati({ ingressi }: { ingressi: Ingressi }) {
  const { netto, tutto, possesso } = ingressi.manca;
  const differiti = useDeferredValue(ingressi);
  return (
    <>
      <Blocco titolo="Gli indicatori">
        <Indicatori ingressi={ingressi} />
      </Blocco>
      <Blocco titolo="Il prezzo che regge il tuo obiettivo" manca={netto}>
        <PrezzoMassimo ingressi={ingressi} />
      </Blocco>
      <Blocco titolo="Se il prezzo cambia" manca={tutto}>
        <TabellaPrezzi ingressi={ingressi} />
      </Blocco>
      <Blocco titolo="Tre scenari" manca={tutto}>
        <TabellaScenari ingressi={ingressi} />
      </Blocco>
      <Blocco titolo="Anno per anno" manca={tutto}>
        <TabellaAnni ingressi={ingressi} />
      </Blocco>
      <Blocco titolo="Quanto può andare diversamente" manca={tutto}>
        <Rischio ingressi={differiti} />
      </Blocco>
      {ingressi.analisi.canone_alternativo_mensile > 0 && (
        <Blocco titolo="Comprare o restare in affitto" manca={possesso}>
          <Affitto ingressi={ingressi} />
        </Blocco>
      )}
    </>
  );
});

function PrezzoMassimo({ ingressi }: { ingressi: Ingressi }) {
  const p = prezzoObiettivo(ingressi);
  if (p.prezzo === null) return <p className="avviso">{p.motivo}</p>;
  return (
    <>
      <div className="numeri">
        <dl>
          <Voce nome="Prezzo attuale" valore={euro(ingressi.operazione.immobile.prezzo)} />
          <Voce nome={`Prezzo massimo per ${conArticolo("il", p.obiettivo)} netto`} valore={euro(p.prezzo)} forte />
          {p.scarto < 0 ? (
            <Voce
              nome="Sconto da ottenere"
              valore={`${euro(-p.scarto)} (${percentuale(-p.scartoSulPrezzo)})`}
              segno="negativo"
            />
          ) : (
            <Voce
              nome="Margine sul prezzo attuale"
              valore={`${euro(p.scarto)} (${percentuale(p.scartoSulPrezzo)})`}
              segno="positivo"
            />
          )}
        </dl>
      </div>
      {p.avviso && <p className="avviso">{p.avviso}</p>}
      <p className="nota">
        È il prezzo a cui il rendimento netto è esattamente l'obiettivo, a parità di canone e di
        importo del mutuo. Non è una stima di mercato: dice quanto vale per te, non quanto vale.
      </p>
    </>
  );
}

function TabellaPrezzi({ ingressi }: { ingressi: Ingressi }) {
  const obiettivo = ingressi.analisi.rendimento_obiettivo;
  return (
      <div className="tabella-scorrevole">
        <table className="numerica">
          <caption className="nota">
            Rendimento e cassa a sette prezzi, a mutuo fermo. La riga evidenziata è il prezzo attuale.
          </caption>
          <thead>
            <tr>
              <th scope="col">Variazione</th>
              <th scope="col">Prezzo</th>
              <th scope="col">Costo totale</th>
              <th scope="col">Esborso iniziale</th>
              <th scope="col">Flusso di cassa annuo</th>
              <th scope="col">Rendimento netto</th>
              <th scope="col">Obiettivo {conArticolo("del", obiettivo)}</th>
            </tr>
          </thead>
          <tbody>
            {righePrezzo(ingressi).map((r) => (
              <tr key={r.variazione} className={r.variazione === 0 ? "scelta" : undefined}>
                <th scope="row">{r.variazione === 0 ? "attuale" : conSegno(r.variazione)}</th>
                <td>{euro(r.prezzo)}</td>
                <td>{euro(r.costoTotale)}</td>
                <td>{euro(r.esborsoIniziale)}</td>
                <td className={segno(r.cashFlow)}>{euro(r.cashFlow)}</td>
                <td>{percentualeConSoglie(r.rendimentoNetto, obiettivo)}</td>
                <td>{r.raggiunto ? "raggiunto" : "non raggiunto"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
  );
}

function TabellaScenari({ ingressi }: { ingressi: Ingressi }) {
  const { righe, tassoFermo, senzaMutuo, conOccupazione, avviso } = treScenari(ingressi);
  return (
    <>
      {avviso && <p className="avviso">{avviso}</p>}
      <div className="tabella-scorrevole">
        <table className="numerica">
          <caption className="nota">
            La stessa operazione sotto tre gruppi di ipotesi. Lo scenario base è quello che hai scritto.
          </caption>
          <thead>
            <tr>
              <th scope="col">Scenario</th>
              {conOccupazione && <th scope="col">Mesi sfitti</th>}
              {conOccupazione && <th scope="col">Morosità</th>}
              {!senzaMutuo && <th scope="col">Tasso</th>}
              <th scope="col">Rivalutazione</th>
              <th scope="col">Ricavo effettivo</th>
              <th scope="col">Flusso di cassa annuo</th>
              <th scope="col">Rendimento netto</th>
              <th scope="col">DSCR</th>
              <th scope="col">Patrimonio a fine orizzonte</th>
            </tr>
          </thead>
          <tbody>
            {righe.map((s) => (
              <tr key={s.nome} className={s.nome === "base" ? "scelta" : undefined}>
                <th scope="row">{s.nome}</th>
                {conOccupazione && <td>{DECIMALE.format(s.mesiSfitto)}</td>}
                {conOccupazione && <td>{percentuale(s.morosita)}</td>}
                {!senzaMutuo && <td>{percentuale(s.tassoAnnuo)}</td>}
                <td>{percentuale(s.rivalutazione)}</td>
                <td>{euro(s.ricavoEffettivo)}</td>
                <td className={segno(s.cashFlow)}>{euro(s.cashFlow)}</td>
                <td>{percentuale(s.rendimentoNetto)}</td>
                <td>{Number.isFinite(s.dscr) ? rapporto(s.dscr, 1) : "senza mutuo"}</td>
                <td>{euro(s.patrimonioNetto)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="nota">
        {!senzaMutuo &&
          (tassoFermo
            ? "Il mutuo è a tasso fisso, quindi il tasso resta lo stesso nei tre scenari. "
            : "Il mutuo non è a tasso fisso, quindi gli scenari muovono anche il tasso. ")}
        Il patrimonio è il valore dell'immobile meno i costi di vendita e il debito residuo.
      </p>
    </>
  );
}

function TabellaAnni({ ingressi }: { ingressi: Ingressi }) {
  const p = proiezione(ingressi);
  return (
    <>
      <div className="numeri">
        <dl>
          <Voce nome="Cassa accumulata prima della vendita" valore={euro(p.cassaCumulata)} segno={segno(p.cassaCumulata)} />
          <Voce nome="Imposta sulla plusvalenza" valore={euro(p.impostaPlusvalenza)} />
          <Voce nome="Incasso netto dalla vendita" valore={euro(p.incassoVendita)} segno={segno(p.incassoVendita)} />
          <Voce nome="Anno in cui la cassa ripaga l'esborso" valore={p.rientro} />
        </dl>
      </div>
      <div className="tabella-scorrevole">
        <table className="numerica">
          <caption className="nota">
            L'anno zero è l'acquisto. La vendita dell'ultimo anno non è nella tabella: sta nel riquadro sopra.
            Il patrimonio netto è il valore meno il debito, prima dei costi di vendita.
          </caption>
          <thead>
            <tr>
              <th scope="col">Anno</th>
              <th scope="col">Ricavo effettivo</th>
              <th scope="col">Costi operativi</th>
              <th scope="col">Imposta</th>
              <th scope="col">Rata</th>
              {p.conDetrazione && <th scope="col">Detrazione</th>}
              <th scope="col">Flusso di cassa</th>
              <th scope="col">Cumulato</th>
              <th scope="col">Valore immobile</th>
              <th scope="col">Debito residuo</th>
              <th scope="col">Patrimonio netto</th>
            </tr>
          </thead>
          <tbody>
            {p.anni.map((a) => (
              <tr key={a.anno}>
                <th scope="row">{a.anno}</th>
                <td>{euro(a.ricavoEffettivo)}</td>
                <td>{euro(a.costiOperativi)}</td>
                <td>{euro(a.imposta)}</td>
                <td>{euro(a.rata)}</td>
                {p.conDetrazione && <td>{euro(a.detrazione)}</td>}
                <td className={segno(a.cashFlow)}>{euro(a.cashFlow)}</td>
                <td className={segno(a.cashFlowCumulato)}>{euro(a.cashFlowCumulato)}</td>
                <td>{euro(a.valoreImmobile)}</td>
                <td>{euro(a.debitoResiduo)}</td>
                <td>{euro(a.patrimonioNetto)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

const Rischio = memo(function Rischio({ ingressi }: { ingressi: Ingressi }) {
  const estrazioni = useMemo(() => estrazioniDaSeme(ESTRAZIONI, SEME), []);
  const esito = useMemo(() => rischioDi(ingressi, estrazioni), [ingressi, estrazioni]);
  // Accade per una resa sola: il valore in differita e' ancora quello di prima.
  if (!esito) return null;
  const { sintesi: s, voci, centro, conCapitale } = esito;
  const { analisi } = ingressi;
  const scarto = percentuale(SCOSTAMENTO_TORNADO);

  const distribuzioni: [string, Distribuzione, (v: number) => string][] = [
    ["Flusso di cassa annuo", s.cashFlow, euro],
    ["Utile netto annuo", s.utileNetto, euro],
    ["Rendimento netto", s.rendimentoNetto, percentuale],
    ["Patrimonio a fine orizzonte", s.patrimonioFinale, euro],
    ["Montante con i flussi reinvestiti", s.montante, euro],
  ];

  return (
    <>
      <Avvisi testi={esito.avvisi} />
      <div className="tabella-scorrevole">
        <table className="numerica">
          <caption className="nota">
            Mille futuri simulati attorno alle tue ipotesi. In uno su venti va peggio della prima
            colonna, in uno su venti meglio dell'ultima.
          </caption>
          <thead>
            <tr>
              <th scope="col">Grandezza</th>
              <th scope="col">Peggiore 5%</th>
              <th scope="col">Mediana</th>
              <th scope="col">Migliore 5%</th>
            </tr>
          </thead>
          <tbody>
            {distribuzioni.map(([nome, d, formato]) => (
              <tr key={nome}>
                <th scope="row">{nome}</th>
                <td className={segno(d.peggiore5)}>{formato(d.peggiore5)}</td>
                <td className={segno(d.mediana)}>{formato(d.mediana)}</td>
                <td className={segno(d.migliore5)}>{formato(d.migliore5)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="numeri">
        <h3>Quanto spesso succede</h3>
        <dl>
          <Voce nome="Il flusso di cassa è negativo" valore={percentuale(s.probCashNegativo)} />
          <Voce
            nome={`Il rendimento netto resta sotto ${conArticolo("il", analisi.rendimento_obiettivo)}`}
            valore={percentuale(s.probSottoObiettivo)}
          />
          {conCapitale && (
            <>
              <Voce
                nome="A fine orizzonte il patrimonio è meno di quanto hai messo all'inizio"
                valore={percentuale(s.probPerditaCapitale)}
              />
              <Voce
                nome={`Rende più del portafoglio ${conArticolo("al", analisi.rendimento_portafoglio)} lordo`}
                valore={percentuale(s.probBatteAlternativa)}
              />
            </>
          )}
        </dl>
        <p className="nota">
          Sono frequenze dentro il modello, non probabilità reali: dipendono dalle incertezze
          scritte sopra. Gli stessi dati danno sempre gli stessi risultati.
        </p>
      </div>

      <div className="tabella-scorrevole">
        <table className="numerica">
          <caption className="nota">
            Quale ipotesi pesa di più: ogni voce mossa da sola {conArticolo("del", SCOSTAMENTO_TORNADO)}, dalla più influente. Il
            flusso di cassa di partenza è {euro(centro)} all'anno.
          </caption>
          <thead>
            <tr>
              <th scope="col">Ipotesi</th>
              <th scope="col">Flusso con {scarto} in meno</th>
              <th scope="col">Flusso con {scarto} in più</th>
              <th scope="col">Ampiezza</th>
            </tr>
          </thead>
          <tbody>
            {voci.map((v) => (
              <tr key={v.variabile}>
                <th scope="row">{v.variabile}</th>
                <td className={segno(v.meno)}>{euro(v.meno)}</td>
                <td className={segno(v.piu)}>{euro(v.piu)}</td>
                <td>{euro(v.ampiezza)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="nota">
        Per il flusso di cassa conviene cercare un dato migliore sulle prime righe. Il prezzo qui
        sposta solo manutenzione e accantonamento per la ristrutturazione, a mutuo fermo: quanto
        conta sul rendimento si legge nella tabella dei prezzi.
      </p>
    </>
  );
});

function Affitto({ ingressi }: { ingressi: Ingressi }) {
  const e = compraOAffitta(ingressi);
  if (!e) return null;
  const { analisi } = ingressi;
  return (
    <>
      <div className="numeri">
        <dl>
          <Voce nome={`Patrimonio comprando, dopo ${inAnni(analisi.orizzonte_anni)}`} valore={euro(e.patrimonioComprando)} />
          <Voce nome="Patrimonio restando in affitto e investendo" valore={euro(e.patrimonioAffittando)} />
          <Voce
            nome={e.differenza < 0 ? "Comprando ne resta meno, di" : "Comprando ne resta di più, di"}
            valore={euro(Math.abs(e.differenza))}
            segno={segno(e.differenza)}
          />
          <Voce nome="Costi annui del proprietario considerati" valore={euro(e.costiProprietario)} />
        </dl>
      </div>
      <Avvisi testi={e.avvisi} />
      <p className="nota">
        Chi resta in affitto investe l'esborso iniziale e, ogni anno, la differenza fra le uscite del
        proprietario e il canone, senza mai saltare. Canone e costi del proprietario, condominio
        intero compreso, crescono con l'inflazione. Il patrimonio di chi compra è al netto dei costi
        di vendita e del debito; la detrazione degli interessi è contata solo se è dichiarata
        l'abitazione principale.
      </p>
    </>
  );
}
