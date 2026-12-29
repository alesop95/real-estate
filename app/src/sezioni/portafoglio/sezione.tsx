// L'area del portafoglio: tutti gli immobili in fila, e il file con cui entrano ed escono.
//
// Mostra e basta, come le altre: che cosa manca a un numero, chi viene prima e che cosa e' gia'
// presente lo decidono il modello accanto e src/condiviso/scambio.ts.

import { useMemo, useRef, useState, type ReactNode } from "react";

import type { Immobile } from "../../condiviso/immobile";
import { ruoloSufficiente } from "../../condiviso/ruoli";
import {
  documentoDa,
  erroreDimensione,
  leggiDocumento,
  nomeFile,
  pianifica,
  type VoceLetta,
} from "../../condiviso/scambio";
import { Errori, Interruttore } from "../../interfaccia/controlli";
import { euro, euroPreciso, numero, percentuale } from "../../interfaccia/formato";
import type { ProprietaPortafoglio } from "../../interfaccia/sezione";

import {
  contaStati,
  dopoClic,
  importa,
  NASCOSTI_INIZIALI,
  ordina,
  ORDINE_INIZIALE,
  rigaDi,
  rimanenti,
} from "./modello";
import type { ChiaveColonna, ChiaveMetrica, EsitoCreazione, RigaPortafoglio } from "./tipi";

const METRICHE: readonly { chiave: ChiaveMetrica; nome: string; scrivi: (v: number) => string }[] = [
  { chiave: "prezzo", nome: "Prezzo", scrivi: euro },
  { chiave: "prezzoAlMq", nome: "Prezzo al mq", scrivi: euro },
  { chiave: "costoTotale", nome: "Costo totale", scrivi: euro },
  { chiave: "esborsoIniziale", nome: "Esborso iniziale", scrivi: euro },
  { chiave: "rataMensile", nome: "Rata mensile", scrivi: euroPreciso },
  { chiave: "rendimentoLordo", nome: "Rendimento lordo", scrivi: percentuale },
  { chiave: "rendimentoNetto", nome: "Rendimento netto", scrivi: percentuale },
  { chiave: "cashFlowAnnuo", nome: "Flusso di cassa annuo", scrivi: euro },
  { chiave: "verificheAperte", nome: "Verifiche aperte", scrivi: numero },
];

const COLONNE: readonly { chiave: ChiaveColonna; nome: string }[] = [
  { chiave: "titolo", nome: "Immobile" },
  ...METRICHE,
  { chiave: "stato", nome: "Stato" },
];

const quantiImmobili = (n: number) => (n === 1 ? "1 immobile" : `${n} immobili`);

export function SezionePortafoglio({ immobili, ruolo, apri, crea }: ProprietaPortafoglio) {
  const puoScrivere = ruoloSufficiente(ruolo, "membro");
  return (
    <section className="scheda">
      <header>
        <h2>Portafoglio</h2>
        <p className="fascia">
          Tutti gli immobili dell'organizzazione in fila, ciascuno calcolato con le proprie ipotesi:
          il suo regime di acquisto, i suoi costi, il suo mutuo, la sua gestione. Serve a scegliere
          quale approfondire, non a decidere quale comprare.
        </p>
      </header>

      {immobili.length === 0 ? (
        <p className="avviso">
          Non c'è ancora nessun immobile da confrontare.{" "}
          {puoScrivere
            ? "Creane uno nell'area Immobile, oppure importa qui sotto un file esportato dal registro locale o da un'altra organizzazione."
            : "Il tuo ruolo è di sola lettura: chiedi a un collega di inserire il primo."}
        </p>
      ) : (
        <Confronto immobili={immobili} apri={apri} />
      )}

      {immobili.length > 0 && <Esportazione immobili={immobili} />}
      {puoScrivere && <Importazione immobili={immobili} crea={crea} />}
    </section>
  );
}

// ---------------------------------------------------------------------------
// La tabella
// ---------------------------------------------------------------------------

function Confronto({ immobili, apri }: Pick<ProprietaPortafoglio, "immobili" | "apri">) {
  const [ordine, setOrdine] = useState(ORDINE_INIZIALE);
  const [nascosti, setNascosti] = useState(NASCOSTI_INIZIALI);

  const righe = useMemo(() => immobili.map(rigaDi), [immobili]);
  const stati = contaStati(righe);
  const visibili = ordina(righe.filter((r) => !nascosti.has(r.stato)), ordine);
  const fuori = stati.filter((s) => nascosti.has(s.stato));
  const conPredefiniti = visibili.filter((r) => r.predefinite.length + r.parziali.length > 0).length;

  const mostra = (stato: string, si: boolean) => {
    const nuovi = new Set(nascosti);
    if (si) nuovi.delete(stato);
    else nuovi.add(stato);
    setNascosti(nuovi);
  };

  return (
    <>
      <fieldset>
        <legend>Stati da mostrare</legend>
        {stati.map(({ stato, quanti }) => (
          <Interruttore
            key={stato}
            etichetta={`${stato} (${quanti})`}
            valore={!nascosti.has(stato)}
            cambia={(si) => mostra(stato, si)}
          />
        ))}
      </fieldset>
      <p className="nota" role="status">
        {quantiImmobili(visibili.length)} in tabella.
        {fuori.length > 0 && ` Nascosti dal filtro: ${fuori.map((s) => `${s.quanti} ${s.stato}`).join(", ")}.`}
      </p>

      {conPredefiniti > 0 && (
        <p className="avviso">
          Il confronto mescola ipotesi dichiarate e valori predefiniti: {quantiImmobili(conPredefiniti)}{" "}
          su {visibili.length} ne usa almeno uno, e sotto il titolo c'è scritto per quale materia. Una
          differenza fra due righe può dipendere da questo e non dalle case.
        </p>
      )}

      {visibili.length === 0 ? (
        <p className="vuoto">Il filtro nasconde tutti gli immobili: riaccendi almeno uno stato.</p>
      ) : (
        <div className="tabella-scorrevole">
          <table className="numerica ordinabile">
            <thead>
              <tr>
                {COLONNE.map(({ chiave, nome }) => (
                  <th
                    key={chiave}
                    scope="col"
                    aria-sort={ordine.colonna === chiave ? ordine.verso : "none"}
                  >
                    <button type="button" onClick={() => setOrdine(dopoClic(ordine, chiave))}>
                      {nome}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visibili.map((r) => (
                <Riga key={r.id} riga={r} apri={apri} />
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="nota">
        Dove manca un dato la casella dice quale, invece di mostrare zero, e la riga va in fondo in
        entrambi i versi. L'agevolazione prima casa si usa una volta sola: più righe possono
        dichiararla perché sono alternative, non acquisti che si sommano.
      </p>
    </>
  );
}

function Riga({ riga, apri }: { riga: RigaPortafoglio; apri: (id: string) => void }) {
  return (
    <tr>
      <th scope="row">
        <button type="button" onClick={() => apri(riga.id)}>
          {riga.titolo}
        </button>
        {riga.comune && <small>{riga.comune}</small>}
        {riga.predefinite.length > 0 && <small>predefiniti: {riga.predefinite.join(", ")}</small>}
        {riga.parziali.length > 0 && <small>predefiniti in parte: {riga.parziali.join(", ")}</small>}
      </th>
      {METRICHE.map(({ chiave, scrivi }) => {
        const m = riga.metriche[chiave];
        if (m.valore === null) {
          return (
            <td key={chiave}>
              <small>manca: {m.manca.join(", ")}</small>
            </td>
          );
        }
        if (chiave === "rataMensile" && riga.senzaMutuo) return <td key={chiave}>senza mutuo</td>;
        const segno = chiave !== "cashFlowAnnuo" ? undefined : m.valore < 0 ? "negativo" : "positivo";
        return (
          <td key={chiave} className={segno}>
            {scrivi(m.valore)}
          </td>
        );
      })}
      <td>{riga.stato}</td>
    </tr>
  );
}

// ---------------------------------------------------------------------------
// Il file in uscita
// ---------------------------------------------------------------------------

function scarica(immobili: readonly Immobile[]) {
  const adesso = new Date();
  const testo = JSON.stringify(documentoDa(immobili, adesso), null, 2);
  const indirizzo = URL.createObjectURL(new Blob([testo], { type: "application/json" }));
  const collegamento = document.createElement("a");
  collegamento.href = indirizzo;
  collegamento.download = nomeFile(adesso);
  collegamento.click();
  URL.revokeObjectURL(indirizzo);
}

function Esportazione({ immobili }: { immobili: readonly Immobile[] }) {
  return (
    <div className="approfondimento">
      <h3>Esporta</h3>
      <p className="avviso">
        Il file contiene i dati dell'organizzazione: indirizzi, prezzi, ipotesi e note delle
        verifiche di tutti gli immobili, compresi quelli che il filtro nasconde. Una volta scaricato
        non è più protetto dall'accesso: trattalo come un documento riservato.
      </p>
      <button type="button" onClick={() => scarica(immobili)}>
        Scarica {quantiImmobili(immobili.length)} in un file JSON
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Il file in entrata
// ---------------------------------------------------------------------------

function Importazione({ immobili, crea }: Pick<ProprietaPortafoglio, "immobili" | "crea">) {
  const [file, setFile] = useState<{ nome: string; voci: VoceLetta[] } | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [esiti, setEsiti] = useState<ReadonlyMap<number, EsitoCreazione>>(new Map());
  const [inCorso, setInCorso] = useState(false);
  const [ancheIncerta, setAncheIncerta] = useState(false);

  // Il piano si rifa' quando l'elenco cambia e non si congela alla scelta del file: se l'elenco
  // stava ancora arrivando, un piano congelato chiamerebbe nuovo cio' che c'e' gia'.
  const piano = useMemo(() => pianifica(file?.voci ?? [], immobili), [file, immobili]);

  // Un file grosso scelto per primo puo' finire di leggersi dopo quello scelto per secondo.
  const lettura = useRef(0);

  const azzera = () => {
    setFile(null);
    setErrore(null);
    setEsiti(new Map());
    setAncheIncerta(false);
  };

  const scegli = async (scelto: File) => {
    azzera();
    const mia = (lettura.current += 1);
    const troppo = erroreDimensione(scelto.size);
    if (troppo) return setErrore(troppo);
    try {
      const testo = await scelto.text();
      if (lettura.current !== mia) return;
      const letto = leggiDocumento(testo);
      if (letto.errore !== null) return setErrore(letto.errore);
      setFile({ nome: scelto.name, voci: letto.voci });
    } catch {
      if (lettura.current === mia) setErrore("il file non si riesce a leggere");
    }
  };

  const conEsito = (esito: EsitoCreazione["esito"]) =>
    (file?.voci ?? []).filter((v) => esiti.get(v.posizione)?.esito === esito);
  const creata = (v: VoceLetta) => esiti.get(v.posizione)?.esito === "creata";
  const create = conEsito("creata");
  const daCreare = piano.nuove.filter((v) => !creata(v));
  // Se intanto e' comparsa nell'elenco non e' piu' incerta: sta fra quelle gia' presenti.
  const incerte = conEsito("incerta").filter((v) => daCreare.includes(v));
  // Una voce appena creata compare ormai anche nell'elenco: non va raccontata come saltata.
  const presenti = piano.presenti.filter((p) => !creata(p.voce));
  const prossime = rimanenti(piano.nuove, esiti, ancheIncerta);
  const tentata = esiti.size > 0;

  const conferma = async () => {
    setInCorso(true);
    setAncheIncerta(false);
    await importa(prossime, crea, (posizione, esito) =>
      setEsiti((prima) => new Map(prima).set(posizione, esito)),
    );
    setInCorso(false);
  };

  const comeFinita = (v: VoceLetta) => {
    const e = esiti.get(v.posizione);
    if (e?.esito === "rifiutata") return ` - non creato: ${e.motivo}`;
    if (e?.esito === "incerta") return ` - esito incerto: ${e.motivo}`;
    return tentata && !inCorso ? " - non ancora tentato" : "";
  };

  return (
    <div className="approfondimento">
      <h3>Importa</h3>
      <p className="nota">
        Legge i file scaricati da qui e quelli preparati dal registro locale. Prima di creare
        qualcosa mostra che cosa succederebbe.
      </p>
      <div className="campo">
        <label>
          <span>File JSON da importare</span>
          <input
            type="file"
            accept=".json,application/json"
            disabled={inCorso}
            onChange={(e) => {
              const scelto = e.target.files?.[0];
              if (scelto) void scegli(scelto);
              // Senza questo, riscegliere lo stesso file dopo averlo corretto non fa niente.
              e.target.value = "";
            }}
          />
        </label>
      </div>

      <Errori errori={errore ? [errore] : []} />

      {file && (
        <>
          <p className="nota">
            {file.nome}: {file.voci.length === 1 ? "1 voce" : `${file.voci.length} voci`}.
          </p>

          <p role="status" className={!tentata ? undefined : daCreare.length === 0 ? "conferma" : "avviso"}>
            {inCorso && "Creazione in corso: resta in quest'area fino alla fine. "}
            {tentata && `Creati ${create.length} di ${create.length + daCreare.length}.`}
          </p>

          {create.length > 0 && (
            <Gruppo titolo={`Creati (${create.length})`}>
              {create.map((v) => (
                <li key={v.posizione}>{v.titolo}</li>
              ))}
            </Gruppo>
          )}
          {daCreare.length > 0 && (
            <Gruppo titolo={`${tentata ? "Non creati" : "Da creare"} (${daCreare.length})`}>
              {daCreare.map((v) => (
                <li key={v.posizione}>
                  {v.titolo}
                  {v.valore?.comune ? `, ${v.valore.comune}` : ""}
                  {comeFinita(v)}
                </li>
              ))}
            </Gruppo>
          )}
          {presenti.length > 0 && (
            <Gruppo titolo={`Saltati perché già presenti (${presenti.length})`}>
              {presenti.map(({ voce, motivo }) => (
                <li key={voce.posizione}>
                  {voce.titolo} - {motivo}
                </li>
              ))}
            </Gruppo>
          )}
          {piano.nonValide.length > 0 && (
            <Gruppo titolo={`Non validi (${piano.nonValide.length})`}>
              {piano.nonValide.map((v) => (
                <li key={v.posizione}>
                  {v.titolo} (posizione {v.posizione}) - {v.errori.join("; ")}
                </li>
              ))}
            </Gruppo>
          )}
          {daCreare.length === 0 && !tentata && (
            <p className="vuoto">In questo file non c'è niente da creare.</p>
          )}

          {incerte.length > 0 && !inCorso && (
            <div className="avviso">
              <p>
                Il server non ha confermato la creazione di {incerte.map((v) => `"${v.titolo}"`).join(", ")},
                che potrebbe esistere lo stesso, e ci si è fermati lì. Controlla l'elenco in un'altra
                scheda del browser prima di ritentare, altrimenti rischi un doppione.
              </p>
              <Interruttore
                etichetta="Ho controllato: non c'è, ritenta anche questo"
                valore={ancheIncerta}
                cambia={setAncheIncerta}
              />
            </div>
          )}

          <div className="azioni">
            {daCreare.length > 0 && (
              <button type="button" onClick={() => void conferma()} disabled={inCorso || prossime.length === 0}>
                {inCorso
                  ? "Creazione..."
                  : tentata
                    ? `Riprova con ${quantiImmobili(prossime.length)}`
                    : `Crea ${quantiImmobili(prossime.length)}`}
              </button>
            )}
            <button type="button" onClick={azzera} disabled={inCorso}>
              {tentata ? "Chiudi" : "Annulla"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function Gruppo({ titolo, children }: { titolo: string; children: ReactNode }) {
  return (
    <>
      <h4>{titolo}</h4>
      <ul>{children}</ul>
    </>
  );
}
