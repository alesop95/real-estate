// L'area della messa a reddito: quanto resta affittando, e con quale regime conviene farlo.
//
// Nel workbook corrisponde al foglio Locazione. Mostra e basta: quale canone vale per
// quale forma, che cosa manca e che cosa si puo' confrontare lo decide il modello accanto.

import { useMemo } from "react";

import type { Immobile } from "../../condiviso/immobile";
import { ruoloSufficiente } from "../../condiviso/ruoli";
import { useBozza } from "../../interfaccia/bozza";
import {
  Azioni,
  CampoNumero,
  CampoPercentuale,
  CampoScelta,
  SenzaImmobile,
  Voce,
} from "../../interfaccia/controlli";
import { euro, percentuale } from "../../interfaccia/formato";
import type { ProprietaSezione } from "../../interfaccia/sezione";
import { REGIMI } from "../../motore/parametri.generati";
import type { Regime } from "../../motore/tipi";

import {
  conCampo,
  conGestione,
  conRegime,
  esitoReddito,
  limiti,
  MASSIMI,
  NOMI_REGIME,
  schedaDa,
  versoInvio,
} from "./modello";
import type { CampoGestione, CampoScheda, EsitoReddito, SchedaReddito, Valore } from "./tipi";

export function SezioneReddito({ immobile, ruolo, salva }: ProprietaSezione) {
  if (!immobile) {
    return (
      <SenzaImmobile titolo="Messa a reddito" ruolo={ruolo}>
        Il conto della locazione parte dal prezzo e dalla rendita catastale, e senza un immobile non
        c'è niente su cui calcolarlo.
      </SenzaImmobile>
    );
  }
  // La chiave rimonta l'area: il testo di un campo percentuale non deve passare a un altro immobile.
  return <RedditoAperto key={immobile.id} immobile={immobile} ruolo={ruolo} salva={salva} />;
}

function RedditoAperto({
  immobile,
  ruolo,
  salva,
}: Pick<ProprietaSezione, "ruolo" | "salva"> & { immobile: Immobile }) {
  const stato = useBozza<SchedaReddito>(
    immobile,
    (i) => schedaDa(i ?? immobile),
    (scheda, i) => versoInvio(scheda, i ?? immobile),
    salva,
  );
  const scheda = stato.bozza;
  const puoScrivere = ruoloSufficiente(ruolo, "membro");
  const esito = useMemo(() => esitoReddito(scheda, immobile), [scheda, immobile]);

  const scegli = (regime: Regime) => stato.cambia((s) => conRegime(s, regime));
  const numero = (campo: CampoScheda) => ({
    valore: scheda[campo],
    massimo: MASSIMI[campo],
    cambia: (v: number) => stato.cambia((s) => conCampo(s, campo, v)),
  });
  const importo = (campo: CampoGestione) => ({
    valore: scheda.gestione[campo],
    massimo: MASSIMI[campo],
    cambia: (v: number) => stato.cambia((s) => conGestione(s, campo, v)),
  });
  const quota = (campo: CampoGestione) => ({
    frazione: scheda.gestione[campo],
    massimo: MASSIMI[campo],
    cambia: (v: number) => stato.cambia((s) => conGestione(s, campo, v)),
  });

  return (
    <section className="scheda">
      <header>
        <h2>Messa a reddito</h2>
        <p className="fascia">
          Il regime si sceglie prima di comprare, perché decide il contratto, il canone ottenibile
          e quindi il prezzo che l'immobile può giustificare. Qui si dichiarano canoni e costi di
          gestione, e i sei regimi si confrontano sugli stessi numeri.
        </p>
      </header>

      {!puoScrivere && (
        <p className="avviso">
          Il tuo ruolo in questa organizzazione è di sola lettura: puoi consultare, non modificare.
        </p>
      )}

      <div className="griglia">
        <fieldset disabled={!puoScrivere}>
          <legend>Contratto e canone</legend>
          <CampoScelta
            etichetta="Regime scelto"
            valore={scheda.gestione.regime}
            opzioni={REGIMI.map((r) => ({ valore: r, nome: NOMI_REGIME[r] }))}
            cambia={scegli}
          />
          <CampoNumero
            etichetta="Canone mensile, contratto a canone libero"
            passo={10}
            {...numero("canone_libero")}
          />
          <CampoNumero
            etichetta="Canone mensile, contratto a canone concordato"
            passo={10}
            {...numero("canone_concordato")}
            nota="Lo fissa l'accordo territoriale del Comune, e di norma è più basso di quello libero. La cedolare ridotta vale solo nei Comuni ad alta tensione abitativa. A zero vale come non dichiarato."
          />
          <CampoNumero
            etichetta="Altro reddito imponibile IRPEF, all'anno"
            passo={1000}
            {...numero("reddito_altro")}
            nota="Conta solo nei due regimi IRPEF, dove il canone si somma a questo reddito e decide lo scaglione."
          />
        </fieldset>

        <fieldset disabled={!puoScrivere}>
          <legend>Sfitto, insoluti e gestione</legend>
          <CampoNumero
            etichetta="Mesi di sfitto all'anno"
            passo={0.5}
            {...importo("mesi_sfitto_annui")}
            nota="Un mese è l'assunzione prudenziale minima: fra un contratto e l'altro ci sono la ricerca e il ripristino."
          />
          <CampoPercentuale etichetta="Morosità, sul canone" {...quota("morosita")} />
          <CampoPercentuale
            etichetta="Gestione affidata a terzi, sul canone"
            {...quota("gestione_su_canone")}
            nota="A zero se si gestisce in proprio. Vale anche per la locazione breve, dove costa di più."
          />
        </fieldset>

        <fieldset disabled={!puoScrivere}>
          <legend>Costi di proprietà</legend>
          <CampoNumero
            etichetta="Spese di condominio, all'anno"
            passo={50}
            {...importo("condominio_annuo")}
            nota="Il totale che l'immobile paga al condominio."
          />
          <CampoPercentuale
            etichetta="Quota di condominio a carico del proprietario"
            {...quota("quota_condominio_a_carico_proprietario")}
            nota="Vale per la locazione lunga. Sulla breve il condominio resta tutto al proprietario, e questa quota non si applica."
          />
          <CampoPercentuale
            etichetta="Manutenzione ordinaria, sul prezzo"
            {...quota("manutenzione_su_valore")}
          />
          <CampoNumero
            etichetta="Assicurazione del fabbricato, all'anno"
            passo={10}
            {...importo("assicurazione_annua")}
          />
          <CampoPercentuale
            etichetta="Aliquota IMU"
            {...quota("aliquota_imu")}
            nota="È quella deliberata dal Comune. La rendita su cui si applica si scrive nell'area Immobile."
          />
        </fieldset>

        <fieldset disabled={!puoScrivere}>
          <legend>Locazione breve</legend>
          <CampoNumero
            etichetta="Ricavi lordi, all'anno"
            passo={100}
            {...importo("ricavi_lordi_brevi_annui")}
            nota="Tariffa per notti occupate davvero: i mesi vuoti stanno già qui dentro, e lo sfitto dichiarato sopra non si applica."
          />
          <CampoPercentuale
            etichetta="Costi variabili, sui ricavi"
            {...quota("costi_variabili_brevi")}
            nota="Pulizie, biancheria, utenze, consumabili e commissioni dei portali."
          />
        </fieldset>

        <Sintesi esito={esito} regime={scheda.gestione.regime} />
      </div>

      {esito.canoneRipreso ? (
        <p className="avviso">
          Il canone {esito.canoneRipreso} è stato ripreso da quello{" "}
          {esito.canoneRipreso === "libero" ? "concordato" : "libero"} scegliendo il regime, e
          nessuno lo ha dichiarato: va corretto. Il concordato di norma è più basso, e finché non lo
          si scrive il confronto lo premia oltre il vero.
        </p>
      ) : (
        esito.canoniUguali && (
          <p className="avviso">
            I due canoni sono uguali. Quello concordato di norma è più basso: se uno dei due è stato
            ripreso dall'altro va corretto, perché finché coincidono il confronto premia il
            concordato oltre il vero.
          </p>
        )
      )}

      {esito.righe.length > 0 && (
        <>
          <Confronto esito={esito} puoScrivere={puoScrivere} scegli={scegli} />
          <Conto esito={esito} nome={NOMI_REGIME[scheda.gestione.regime]} />
        </>
      )}

      <div className="approfondimento">
        <h3>Che cosa questi numeri non dicono</h3>
        <ul>
          {limiti(scheda.gestione.regime).map((nota) => (
            <li key={nota}>{nota}</li>
          ))}
        </ul>
      </div>

      <Azioni
        puoScrivere={puoScrivere}
        stato={stato}
      />
    </section>
  );
}

const segno = (valore: Valore) => (valore === null ? undefined : valore < 0 ? "negativo" : "positivo");
const inEuro = (valore: Valore) => (valore === null ? "non calcolabile" : euro(valore));
const inPercento = (valore: Valore) => (valore === null ? "non calcolabile" : percentuale(valore));

function Sintesi({ esito, regime }: { esito: EsitoReddito; regime: Regime }) {
  const { scelta, migliore } = esito;
  return (
    <aside className="numeri">
      <h3>Con il regime scelto</h3>
      {esito.illeggibile ? (
        <p className="avviso">
          Una percentuale non si riesce a leggere: correggila dove è segnalata, e i numeri tornano.
        </p>
      ) : esito.manca.length > 0 ? (
        <p className="avviso">
          Il conto non si può fare: manca {esito.manca.join(" e ")}. Da scrivere nell'area Immobile.
        </p>
      ) : scelta?.posizione == null ? (
        <p className="avviso">
          {NOMI_REGIME[regime]}: {scelta?.motivo}. Il ricavo si scrive in questa pagina.
        </p>
      ) : (
        <>
          <dl>
            <Voce nome="Regime" valore={scelta.nome} />
            <Voce nome="Utile netto annuo" valore={inEuro(scelta.utileNetto)} forte />
            <Voce
              nome="Cash flow dopo la rata"
              valore={inEuro(scelta.cashFlow)}
              segno={segno(scelta.cashFlow)}
            />
            <Voce nome="Rendimento lordo, sul prezzo" valore={inPercento(scelta.rendimentoLordo)} />
            <Voce
              nome="Rendimento netto, sul costo totale"
              valore={inPercento(scelta.rendimentoNetto)}
            />
          </dl>
          <p className="nota">
            {migliore
              ? `${migliore.nome} lascerebbe ${euro(migliore.differenza)} in più all'anno${
                  migliore.canonePresunto ? ", ma con un canone presunto" : ""
                }.`
              : "Nessuno dei regimi confrontabili lascia di più."}
          </p>
        </>
      )}
      {scelta && esito.mancaCashFlow && (
        <p className="nota">Per il cash flow manca {esito.mancaCashFlow}.</p>
      )}
      {scelta && esito.mancaRendimentoNetto && (
        <p className="nota">Per il rendimento netto manca {esito.mancaRendimentoNetto}.</p>
      )}
    </aside>
  );
}

function Confronto({
  esito,
  puoScrivere,
  scegli,
}: {
  esito: EsitoReddito;
  puoScrivere: boolean;
  scegli: (regime: Regime) => void;
}) {
  return (
    <div className="approfondimento">
      <h3>I sei regimi a confronto</h3>
      <div className="tabella-scorrevole">
        <table className="numerica">
          <caption>
            Importi annui, in ordine di utile netto. Confrontabili: {esito.confrontabili} su{" "}
            {esito.righe.length}.
          </caption>
          <thead>
            <tr>
              <th scope="col">Regime</th>
              <th scope="col">Posizione</th>
              <th scope="col">Utile netto</th>
              <th scope="col">Cash flow</th>
              <th scope="col">Rendimento lordo</th>
              <th scope="col">Rendimento netto</th>
              <th scope="col">Scelta</th>
            </tr>
          </thead>
          <tbody>
            {esito.righe.map((r) => (
              <tr key={r.regime} className={r.scelto ? "scelta" : undefined}>
                <th scope="row">
                  {r.nome}
                  {r.canonePresunto && <small> (canone presunto)</small>}
                </th>
                {r.posizione === null ? (
                  <td colSpan={5}>non confrontabile: {r.motivo}</td>
                ) : (
                  <>
                    <td>{r.posizione}</td>
                    <td className={segno(r.utileNetto)}>{inEuro(r.utileNetto)}</td>
                    <td className={segno(r.cashFlow)}>{inEuro(r.cashFlow)}</td>
                    <td>{inPercento(r.rendimentoLordo)}</td>
                    <td>{inPercento(r.rendimentoNetto)}</td>
                  </>
                )}
                <td>
                  {/* Il pulsante resta anche sulla riga scelta: togliendolo, chi lo ha premuto da
                      tastiera perderebbe il punto della pagina in cui si trova. */}
                  <button
                    type="button"
                    disabled={!puoScrivere}
                    aria-label={`${r.scelto ? "Regime scelto" : "Usa questo regime"}: ${r.nome}`}
                    onClick={() => scegli(r.regime)}
                  >
                    {r.scelto ? "Regime scelto" : "Usa questo regime"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {esito.canoneDaDichiarare && (
        <p className="nota">
          Dove è scritto «canone presunto» la riga usa il canone dell'altra forma contrattuale. Per un
          confronto vero compila il canone mensile a canone {esito.canoneDaDichiarare}.
        </p>
      )}
    </div>
  );
}

function Conto({ esito, nome }: { esito: EsitoReddito; nome: string }) {
  // Senza ricavo il motivo e' gia' nella sintesi, e una colonna di soli costi sembrerebbe una perdita.
  if (esito.conto.length === 0) return null;
  return (
    <div className="approfondimento">
      <h3>Dal canone a quello che resta</h3>
      <div className="tabella-scorrevole">
        <table className="numerica">
          <caption>Conto economico annuo: {nome}</caption>
          <thead>
            <tr>
              <th scope="col">Voce</th>
              <th scope="col">Importo</th>
              <th scope="col">Dove si modifica</th>
            </tr>
          </thead>
          <tbody>
            {esito.conto.map((r) => (
              <tr key={r.voce}>
                <th scope="row">{r.totale ? <strong>{r.voce}</strong> : r.voce}</th>
                <td className={r.totale ? segno(r.importo) : undefined}>
                  {r.totale ? <strong>{euro(r.importo)}</strong> : euro(r.importo)}
                </td>
                <td>{r.origine}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="nota">
        Il prezzo e la rendita si scrivono nell'area Immobile. La rata nasce dall'importo del mutuo,
        nell'area Costo dell'operazione, e da tasso e durata, nell'area Finanziamento. La
        polizza legata al mutuo, che si scrive in Finanziamento, non è compresa in questo conto. La
        ristrutturazione periodica è un accantonamento del modello: arriva una volta ogni molti anni,
        ma ignorarla gonfia il rendimento di tutti gli altri.
      </p>
    </div>
  );
}
