// L'area del finanziamento: quanto costa il mutuo, e che cosa succede se qualcosa cambia.
//
// Corrisponde ai fogli Mutuo, Simulatore mutuo e Ammortamento. Mostra e basta: i numeri, i motivi
// per cui un numero manca e gli avvisi li decide il modello accanto.

import { useMemo, useState } from "react";

import type { Immobile } from "../../condiviso/immobile";
import { MASSIMI, MESE_MASSIMO } from "../../condiviso/ipotesi";
import { ruoloSufficiente } from "../../condiviso/ruoli";
import { useBozza } from "../../interfaccia/bozza";
import {
  Azioni,
  CampoNumero,
  CampoPercentuale,
  CampoPercentualeFacoltativo,
  CampoScelta,
  IngressoPercentuale,
  SenzaImmobile,
  Voce,
} from "../../interfaccia/controlli";
import { euro, euroPreciso, percentuale, percentualeConSoglie, rapporto } from "../../interfaccia/formato";
import type { ProprietaSezione } from "../../interfaccia/sezione";
import { GRADINI_MASSIMI, mutuo as parametriMutuo } from "../../motore/parametri.generati";
import type { ConversioneTasso, EffettoRimborso } from "../../motore/tipi";

import { durata, tasso } from "./formato";
import {
  conGradino,
  conGradinoNuovo,
  conMutuo,
  conSimulatore,
  quadro,
  schedaDa,
  senzaGradino,
  tassoDalGradino,
  TASSO_MASSIMO,
  TIPI_MUTUO,
  versoInvio,
} from "./modello";
import { TabellaConfronto, TabellaPiano } from "./tabelle";
import type { Indicatore, Piano, QuadroFinanziamento, QuadroSurroga, SchedaFinanziamento } from "./tipi";

const EFFETTI: readonly { valore: EffettoRimborso; nome: string }[] = [
  { valore: "riduci_durata", nome: "la rata resta, cambia la durata" },
  { valore: "riduci_rata", nome: "la durata resta, cambia la rata" },
];

const CONVERSIONI: readonly { valore: ConversioneTasso; nome: string }[] = [
  { valore: "banca", nome: "diviso dodici, come nei contratti" },
  { valore: "composta", nome: "capitalizzazione composta" },
];

type Cambia = (aggiorna: (s: SchedaFinanziamento) => SchedaFinanziamento) => void;

const scritto = (i: Indicatore, scrivi: (v: number) => string) =>
  i.valore === null ? i.manca : scrivi(i.valore);

export function SezioneFinanziamento({ immobile, ruolo, salva }: ProprietaSezione) {
  if (!immobile) {
    return (
      <SenzaImmobile titolo="Finanziamento" ruolo={ruolo}>
        Il mutuo si valuta sull'immobile che deve comprare.
      </SenzaImmobile>
    );
  }
  // La chiave fa ripartire anche i campi che tengono il testo in corso di scrittura: senza,
  // resterebbe quello dell'immobile precedente.
  return <FinanziamentoAperto key={immobile.id} immobile={immobile} ruolo={ruolo} salva={salva} />;
}

function FinanziamentoAperto({
  immobile,
  ruolo,
  salva,
}: Pick<ProprietaSezione, "ruolo" | "salva"> & { immobile: Immobile }) {
  const stato = useBozza<SchedaFinanziamento>(
    immobile,
    (i) => schedaDa(i ?? immobile),
    (scheda, i) => versoInvio(scheda, i ?? immobile),
    salva,
  );
  const scheda = stato.bozza;
  const puoScrivere = ruoloSufficiente(ruolo, "membro");
  const numeri = useMemo(() => quadro(scheda, immobile), [scheda, immobile]);

  return (
    <section className="scheda">
      <header>
        <h2>Finanziamento</h2>
        <p className="fascia">
          Quanto si paga ogni mese, quanto costa il denaro in tutto, e che cosa cambia se il tasso
          sale, se si rimborsa prima della scadenza o se si trasferisce il mutuo a un'altra banca.
        </p>
      </header>

      {!puoScrivere && (
        <p className="avviso">
          Il tuo ruolo in questa organizzazione è di sola lettura: puoi consultare, non modificare.
        </p>
      )}
      {numeri.manca.length > 0 && (
        <p className="avviso" role="status">
          La rata non si può calcolare. Manca: {numeri.manca.join("; ")}.
        </p>
      )}

      <div className="griglia">
        <CampiMutuo scheda={scheda} cambia={stato.cambia} puoScrivere={puoScrivere} />
        <Numeri scheda={scheda} numeri={numeri} />
      </div>

      <div className="approfondimento">
        <h3>Che cosa succede se</h3>
        <div className="griglia">
          <CampiVersamenti scheda={scheda} cambia={stato.cambia} puoScrivere={puoScrivere} />
          <CampiTasso scheda={scheda} cambia={stato.cambia} puoScrivere={puoScrivere} numeri={numeri} />
        </div>
      </div>

      <div className="approfondimento">
        {numeri.avvisi.map((a) => (
          <p key={a} className="avviso">
            {a}
          </p>
        ))}
        {numeri.confronto ? (
          <TabellaConfronto confronto={numeri.confronto} />
        ) : (
          numeri.manca.length === 0 && (
            <p className="vuoto">
              Indica un versamento anticipato o un gradino del tasso per confrontare il piano base con
              quello simulato.
            </p>
          )
        )}
      </div>

      <div className="approfondimento">
        <h3>Surroga</h3>
        <div className="griglia">
          <CampiSurroga scheda={scheda} cambia={stato.cambia} puoScrivere={puoScrivere} />
          <EsitoDellaSurroga surroga={numeri.surroga} />
        </div>
      </div>

      {numeri.piani.length > 0 && <Ammortamento piani={numeri.piani} />}

      <Azioni
        puoScrivere={puoScrivere}
        stato={stato}
      />
    </section>
  );
}

interface ProprietaCampi {
  scheda: SchedaFinanziamento;
  cambia: Cambia;
  puoScrivere: boolean;
}

// ---------------------------------------------------------------------------
// Il mutuo
// ---------------------------------------------------------------------------

function CampiMutuo({ scheda, cambia, puoScrivere }: ProprietaCampi) {
  const f = scheda.finanziamento;
  // Un documento puo' portare un tipo che qui non c'e': si mostra invece di sostituirlo in silenzio.
  const tipi = (TIPI_MUTUO as readonly string[]).includes(f.tipo) ? TIPI_MUTUO : [...TIPI_MUTUO, f.tipo];
  return (
    <fieldset disabled={!puoScrivere}>
      <legend>Condizioni del mutuo</legend>
      <CampoPercentuale
        etichetta="Tasso annuo nominale, in percentuale"
        frazione={f.tasso_annuo}
        massimo={TASSO_MASSIMO}
        cambia={(v) => cambia((s) => conMutuo(s, { tasso_annuo: v }))}
        nota="È il TAN del preventivo. Per un variabile si scrive la somma di Euribor e spread."
      />
      <CampoNumero
        etichetta="Durata in anni"
        valore={f.durata_anni}
        massimo={MASSIMI.finanziamento.durata_anni}
        cambia={(v) => cambia((s) => conMutuo(s, { durata_anni: v }))}
        nota="Allungare abbassa la rata e alza gli interessi totali."
      />
      <CampoScelta
        etichetta="Tipo di tasso"
        valore={f.tipo}
        opzioni={tipi.map((t) => ({ valore: t, nome: t }))}
        cambia={(v) => cambia((s) => conMutuo(s, { tipo: v }))}
      />
      <CampoNumero
        etichetta="Polizza incendio, all'anno"
        valore={f.polizza_annua}
        passo={10}
        massimo={MASSIMI.finanziamento.polizza_annua}
        cambia={(v) => cambia((s) => conMutuo(s, { polizza_annua: v }))}
        nota="Entra nel tasso effettivo qui accanto. Il flusso di cassa usa invece l'assicurazione dichiarata nell'area Messa a reddito."
      />
    </fieldset>
  );
}

function Numeri({ scheda, numeri }: { scheda: SchedaFinanziamento; numeri: QuadroFinanziamento }) {
  const f = scheda.finanziamento;
  const { rataMensile, interessiTotali, totalePagato, ltv, fasciaLtv, dscr, redditoCopreRata } = numeri;
  return (
    <aside className="numeri">
      <h3>Quanto costa</h3>
      <dl>
        <Voce nome="Rata mensile" valore={rataMensile === null ? "non calcolabile" : euroPreciso(rataMensile)} forte />
        {interessiTotali !== null && totalePagato !== null && (
          <>
            <Voce nome="Interessi totali" valore={euro(interessiTotali)} />
            <Voce nome="Totale restituito" valore={euro(totalePagato)} />
          </>
        )}
        <Voce nome="Tasso effettivo stimato" valore={scritto(numeri.tassoEffettivo, tasso)} />
        <Voce
          nome="Mutuo sul prezzo (LTV)"
          valore={scritto(ltv, (v) =>
            percentualeConSoglie(v, parametriMutuo.ltvOrdinarioMax, parametriMutuo.ltvConFondoConsap),
          )}
          segno={fasciaLtv === null || fasciaLtv === "ordinaria" ? undefined : "negativo"}
        />
        <Voce
          nome="Reddito operativo sulla rata (DSCR)"
          valore={scritto(dscr, (v) => rapporto(v, 1))}
          segno={redditoCopreRata === null ? undefined : redditoCopreRata ? "positivo" : "negativo"}
        />
      </dl>

      {/* Soglia e conseguenza: docs/guida-tecnica, voce Loan to value, e docs/fonti.md, riga Consap. */}
      {fasciaLtv === "con garanzia" && (
        <p className="avviso">
          La richiesta supera la quota ordinaria, {percentuale(parametriMutuo.ltvOrdinarioMax)} del
          prezzo: servono garanzie ulteriori, di solito quella del fondo Consap, e le condizioni
          peggiorano.
        </p>
      )}
      {fasciaLtv === "oltre la garanzia" && (
        <p className="avviso">
          La richiesta supera il prezzo dell'immobile, cioè anche il rapporto massimo ammesso con la
          garanzia del fondo Consap.
        </p>
      )}
      {redditoCopreRata === false && (
        <p className="avviso">
          Il DSCR è sotto uno: il reddito dell'immobile non copre la rata, e la differenza esce di tasca
          tua.
        </p>
      )}

      <h3>Dichiarati nell'area Costo dell'operazione</h3>
      <dl>
        <Voce nome="Importo richiesto alla banca" valore={euro(f.importo)} />
        <Voce nome="Istruttoria" valore={euro(f.istruttoria)} />
        <Voce nome="Perizia" valore={euro(f.perizia)} />
        <Voce nome="Notaio per l'atto di mutuo" valore={euro(f.notaio_atto_mutuo)} />
      </dl>
      <p className="nota">Questi quattro valori si modificano là: qui si leggono soltanto.</p>
      <p className="nota">
        Il tasso effettivo aggiunge al TAN imposta sostitutiva, istruttoria, perizia e polizza. È una
        stima interna: il TAEG di legge segue regole proprie e si legge nel prospetto della banca.
      </p>
    </aside>
  );
}

// ---------------------------------------------------------------------------
// Il simulatore
// ---------------------------------------------------------------------------

function CampiVersamenti({ scheda, cambia, puoScrivere }: ProprietaCampi) {
  const s = scheda.simulatore;
  return (
    <fieldset disabled={!puoScrivere}>
      <legend>Versamenti anticipati</legend>
      <CampoNumero
        etichetta="Versamento in più ogni mese"
        valore={s.versamento_mensile}
        passo={50}
        massimo={MASSIMI.simulatore.versamento_mensile}
        cambia={(v) => cambia((x) => conSimulatore(x, { versamento_mensile: v }))}
      />
      <CampoNumero
        etichetta="Versamento una tantum"
        valore={s.versamento_unico}
        passo={1000}
        massimo={MASSIMI.simulatore.versamento_unico}
        cambia={(v) => cambia((x) => conSimulatore(x, { versamento_unico: v }))}
      />
      <CampoNumero
        etichetta="Mese del versamento una tantum"
        valore={s.mese_versamento_unico}
        minimo={1}
        massimo={MESE_MASSIMO}
        cambia={(v) => cambia((x) => conSimulatore(x, { mese_versamento_unico: v }))}
        nota="Contato dalla prima rata: il mese 37 è il primo del quarto anno."
      />
      <CampoScelta
        etichetta="Effetto sul piano"
        valore={s.effetto}
        opzioni={EFFETTI}
        cambia={(v) => cambia((x) => conSimulatore(x, { effetto: v }))}
        nota="Vale anche per i gradini del tasso. Il variabile italiano tiene ferma la scadenza e sposta l'aumento sulla rata: per simulare un rialzo scegli che cambi la rata."
      />
    </fieldset>
  );
}

function CampiTasso({ scheda, cambia, puoScrivere, numeri }: ProprietaCampi & { numeri: QuadroFinanziamento }) {
  const { gradini, conversione } = scheda.simulatore;
  return (
    <fieldset disabled={!puoScrivere}>
      <legend>Percorso del tasso</legend>
      <CampoScelta
        etichetta="Dal tasso annuo a quello mensile"
        valore={conversione}
        opzioni={CONVERSIONI}
        cambia={(v) => cambia((s) => conSimulatore(s, { conversione: v }))}
        nota={
          numeri.rataComposta === null
            ? "Vale per il piano simulato e per il piano base con cui lo si confronta."
            : `Vale per il piano simulato e per il piano base con cui lo si confronta, che parte da una rata di ${euroPreciso(numeri.rataComposta)}. I numeri in alto, la surroga e il piano di ammortamento base restano quelli del contratto.`
        }
      />
      {gradini.length > 0 && (
        <div className="tabella-scorrevole">
          <table className="numerica">
            <caption>Gradini del tasso, in punti percentuali sul tasso di partenza</caption>
            <thead>
              <tr>
                <th scope="col">Gradino</th>
                <th scope="col">Dal mese</th>
                <th scope="col">Variazione</th>
                <th scope="col">Tasso</th>
                <th scope="col">Azione</th>
              </tr>
            </thead>
            <tbody>
              {/* Il numero di righe sta nella chiave: togliendone una, il testo non valido della riga
                  tolta passerebbe altrimenti a quella che ne prende il posto. */}
              {gradini.map((g, i) => (
                <tr key={`${gradini.length}-${i}`}>
                  <th scope="row">{i + 1}</th>
                  <td>
                    <input
                      type="number"
                      min={1}
                      max={MESE_MASSIMO}
                      value={g.dal_mese}
                      aria-label={`Gradino ${i + 1}, dal mese`}
                      onChange={(e) => cambia((s) => conGradino(s, i, { dal_mese: Number(e.target.value) }))}
                    />
                  </td>
                  <td>
                    <IngressoPercentuale
                      nome={`Gradino ${i + 1}, variazione in punti`}
                      frazione={g.variazione}
                      minimo={-TASSO_MASSIMO}
                      massimo={TASSO_MASSIMO}
                      cambia={(v) => cambia((s) => conGradino(s, i, { variazione: v }))}
                    />
                  </td>
                  <td>{scritto(tassoDalGradino(scheda, g), tasso)}</td>
                  <td>
                    <button
                      type="button"
                      aria-label={`Togli il gradino ${i + 1}`}
                      onClick={() => cambia((s) => senzaGradino(s, i))}
                    >
                      Togli
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <button
        type="button"
        disabled={gradini.length >= GRADINI_MASSIMI}
        onClick={() => cambia(conGradinoNuovo)}
      >
        Aggiungi un gradino
      </button>
      {/* La risalita dell'Euribor: docs/guida-al-workbook.md, dalla serie della Banca centrale europea. */}
      <p className="nota">
        Ogni variazione si conta dal tasso di partenza e non dal gradino precedente, fino a{" "}
        {GRADINI_MASSIMI} gradini. Come misura di un rialzo severo: fra giugno 2022 e giugno 2023
        l'Euribor a tre mesi è salito di 3,78 punti.
      </p>
    </fieldset>
  );
}

// ---------------------------------------------------------------------------
// La surroga
// ---------------------------------------------------------------------------

function CampiSurroga({ scheda, cambia, puoScrivere }: ProprietaCampi) {
  const s = scheda.simulatore;
  return (
    <fieldset disabled={!puoScrivere}>
      <legend>Offerta della nuova banca</legend>
      <CampoPercentualeFacoltativo
        etichetta="Tasso offerto, in percentuale"
        frazione={s.surroga_tasso_annuo}
        massimo={TASSO_MASSIMO}
        cambia={(v) => cambia((x) => conSimulatore(x, { surroga_tasso_annuo: v }))}
        nota="Lascia vuoto finché non hai un'offerta."
      />
      <CampoNumero
        etichetta="Mese della prima rata nuova"
        valore={s.surroga_mese}
        minimo={1}
        massimo={MESE_MASSIMO}
        cambia={(v) => cambia((x) => conSimulatore(x, { surroga_mese: v }))}
        nota="Contato dall'inizio del mutuo attuale."
      />
      <CampoNumero
        etichetta="Durata del nuovo mutuo, in mesi"
        valore={s.surroga_mesi}
        massimo={MESE_MASSIMO}
        cambia={(v) => cambia((x) => conSimulatore(x, { surroga_mesi: v }))}
        nota="Zero significa i mesi che restano a quello attuale."
      />
      {/* La gratuita' della portabilita': docs/guida-tecnica, diritti del cliente verso la banca. */}
      <CampoNumero
        etichetta="Costi a tuo carico"
        valore={s.surroga_costi}
        passo={50}
        massimo={MASSIMI.simulatore.surroga_costi}
        cambia={(v) => cambia((x) => conSimulatore(x, { surroga_costi: v }))}
        nota="Per legge la portabilità è gratuita: qui va solo ciò che paghi comunque, per esempio una nuova polizza."
      />
    </fieldset>
  );
}

function EsitoDellaSurroga({ surroga }: { surroga: QuadroSurroga }) {
  if (surroga.stato !== "calcolata") {
    return (
      <aside className="numeri">
        <h3>Conviene?</h3>
        <p className="vuoto">
          {surroga.stato === "non dichiarata"
            ? "Indica il tasso offerto dalla nuova banca per vedere quanto si risparmia e da quando."
            : surroga.motivo}
        </p>
      </aside>
    );
  }
  const { esito, ratePerPareggio, rataIngannevole } = surroga;
  const segno = esito.risparmioTotale > 0 ? "positivo" : esito.risparmioTotale < 0 ? "negativo" : undefined;
  return (
    <aside className="numeri">
      <h3>Conviene?</h3>
      <dl>
        <Voce
          nome={esito.risparmioTotale < 0 ? "Costo in più, in tutto" : "Risparmio totale"}
          valore={euro(Math.abs(esito.risparmioTotale))}
          segno={segno}
        />
        <Voce
          nome="Pareggio"
          valore={
            ratePerPareggio === null
              ? "non si raggiunge"
              : `al mese ${esito.mesePareggio}, dopo ${durata(ratePerPareggio)}`
          }
        />
        <Voce nome="Debito trasferito" valore={euro(esito.debitoTrasferito)} />
        <Voce nome="Rata attuale" valore={euroPreciso(esito.rataAttuale)} />
        <Voce nome="Rata nuova" valore={euroPreciso(esito.rataNuova)} />
        <Voce nome="Durata che resta oggi" valore={durata(esito.mesiResidui)} />
        <Voce nome="Durata nuova" valore={durata(esito.mesiNuovi)} />
        <Voce nome="Interessi che restano oggi" valore={euro(esito.interessiResidui)} />
        <Voce nome="Interessi del nuovo mutuo" valore={euro(esito.interessiNuovi)} />
        <Voce nome="Costi" valore={euro(esito.costi)} />
      </dl>
      {rataIngannevole && (
        <p className="avviso">
          La rata scende di {euroPreciso(esito.risparmioRata)}, ma in tutto si paga di più: interessi del
          nuovo mutuo e costi superano gli interessi che si evitano. Succede soprattutto quando la durata si
          allunga.
        </p>
      )}
      <p className="nota">
        Il pareggio è il mese da cui gli interessi evitati superano i costi senza più tornare indietro. Il
        confronto parte dal piano base: versamenti anticipati e gradini del tasso non vi entrano.
      </p>
    </aside>
  );
}

// ---------------------------------------------------------------------------
// Il piano di ammortamento
// ---------------------------------------------------------------------------

function Ammortamento({ piani }: { piani: readonly Piano[] }) {
  const [scelto, setScelto] = useState<Piano["chiave"]>("base");
  // Il piano scelto puo' sparire, per esempio togliendo l'ultimo evento: allora si torna al base.
  const piano = piani.find((p) => p.chiave === scelto) ?? piani[0];
  return (
    <div className="approfondimento">
      <h3>Piano di ammortamento</h3>
      {piani.length > 1 && (
        <CampoScelta
          etichetta="Piano da mostrare"
          valore={piano.chiave}
          opzioni={piani.map((p) => ({ valore: p.chiave, nome: p.nome }))}
          cambia={setScelto}
        />
      )}
      <TabellaPiano piano={piano} />
    </div>
  );
}
