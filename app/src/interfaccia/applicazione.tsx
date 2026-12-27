// Il guscio: chi sei, in quale organizzazione stai guardando, quale immobile e' aperto e quale
// area lo sta mostrando.
//
// Tre stati contano davvero, e ciascuno merita una risposta diversa. Non autenticato non si
// verifica quasi mai in esercizio, perche' davanti all'applicazione sta Access e chi arriva fin
// qui ha gia' superato l'accesso: quando succede, e' una sessione scaduta, e la risposta e'
// ricaricare. Autenticato ma senza organizzazioni si verifica al primo ingresso di una persona
// nuova, ed e' il comportamento voluto dallo schema, non un errore: un utente che non e' membro di
// niente entra e non vede niente. Merita percio' un messaggio che dica cosa fare, non una pagina
// vuota che sembra un guasto.
//
// L'immobile aperto sta qui e non nelle aree, e la scelta e' la stessa dell'elenco: e' una
// proprieta' della sessione di lavoro e non di una schermata, come nel workbook il foglio Immobile
// alimenta tutti gli altri. Ne discende che cambiare area non perde il contesto, e che il server
// riceve una richiesta sola per l'elenco invece di una per area.
//
// La scelta dell'organizzazione resta sempre visibile quando ce n'e' piu' di una, e non e'
// pignoleria: su un prodotto venduto a piu' agenzie, sapere in quale perimetro si sta scrivendo e'
// la prima informazione, non un dettaglio di configurazione.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { ImmobileInviato } from "../condiviso/immobile";
import { NOME_LIVELLO, NOME_RUOLO, ruoloSufficiente } from "../condiviso/ruoli";
import { SezioneAmministrazione } from "../sezioni/amministrazione/sezione";
import { SezioneCosto } from "../sezioni/costo/sezione";
import { SezioneDecisione } from "../sezioni/decisione/sezione";
import { SezioneFinanziamento } from "../sezioni/finanziamento/sezione";
import { SezioneImmobile } from "../sezioni/immobile/sezione";
import { useImmobili } from "../sezioni/immobile/hook";
import { SezionePortafoglio } from "../sezioni/portafoglio/sezione";
import { SezioneReddito } from "../sezioni/reddito/sezione";

import { AREE } from "./aree";
import { SegnalaBozza } from "./bozza";
import { creaCliente, type Cliente, type Io } from "./cliente";
import { Elenco } from "./elenco";
import type { FonteCatasto, ProprietaSezione } from "./sezione";

interface Proprieta {
  /** Iniettabile: le prove passano un cliente che parla con un server finto. */
  cliente?: Cliente;
}

/**
 * La chiave della schermata di amministrazione.
 *
 * Non sta in AREE e la ragione e' scritta in ProprietaAmministrazione: non lavora su un immobile,
 * lavora su chi puo' vederli. Compare in coda alla navigazione, e per la maggior parte delle
 * persone quel che ci trovano e' soltanto con chi condividono l'archivio.
 */
const AMMINISTRAZIONE = "amministrazione";

export function Applicazione({ cliente: clienteEsterno }: Proprieta = {}) {
  const cliente = useMemo(() => clienteEsterno ?? creaCliente(), [clienteEsterno]);
  const [io, setIo] = useState<Io | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [caricamento, setCaricamento] = useState(true);
  const [organizzazione, setOrganizzazione] = useState<string | null>(null);
  // Sta qui e non nella scrivania, che si rimonta a ogni cambio di organizzazione: chi confronta
  // due archivi deve restare nell'area in cui si trova.
  const [area, setArea] = useState("immobile");

  const carica = useCallback(() => {
    setCaricamento(true);
    setErrore(null);
    cliente
      .io()
      .then((risposta) => {
        setIo(risposta);
        setOrganizzazione(risposta.organizzazioni[0]?.id ?? null);
        // Chi entra senza appartenenze ma con un livello di piattaforma parte dall'amministrazione,
        // che e' la sola schermata che per lui abbia qualcosa dentro. Si decide una volta: rifarlo a
        // ogni resa lo sposterebbe da li' appena crea la sua prima organizzazione.
        if (risposta.organizzazioni.length === 0) setArea(AMMINISTRAZIONE);
        setCaricamento(false);
      })
      .catch((e: unknown) => {
        setErrore(e instanceof Error ? e.message : "errore imprevisto");
        setCaricamento(false);
      });
  }, [cliente]);

  useEffect(carica, [carica]);

  // Dopo una scrittura nell'amministrazione puo' cambiare cio' a cui si appartiene. Si rilegge senza
  // passare dallo stato di caricamento, che smonterebbe la schermata con la sua conferma. Se cambia
  // l'organizzazione aperta la scrivania si rimonta comunque, e la conferma si perde: l'esito si
  // legge allora nella testata e nel registro.
  const rileggi = useCallback(async () => {
    const risposta = await cliente.io();
    setIo(risposta);
    setOrganizzazione((attuale) =>
      risposta.organizzazioni.some((o) => o.id === attuale)
        ? attuale
        : (risposta.organizzazioni[0]?.id ?? null),
    );
  }, [cliente]);

  if (caricamento) {
    return <p className="attesa">Caricamento...</p>;
  }

  if (errore) {
    return (
      <main className="avvio">
        <h1>Non è stato possibile riconoscerti</h1>
        <p className="errore" role="alert">
          {errore}
        </p>
        <p>
          Se la sessione è scaduta basta ricaricare la pagina: l'accesso viene chiesto di nuovo e
          si rientra dove si era.
        </p>
        <button type="button" onClick={carica}>
          Riprova
        </button>
      </main>
    );
  }

  // Chi non appartiene a nulla e non ha nemmeno un livello di piattaforma non ha niente da
  // vedere, ed e' il comportamento voluto dallo schema. Chi un livello ce l'ha invece prosegue,
  // anche senza appartenenze: e' il caso del primo superamministratore, che prima di creare
  // qualunque organizzazione non ne ha nessuna, e che fermato qui non potrebbe mai arrivare al
  // pannello con cui se ne crea una. E' il difetto piu' facile da introdurre in un pannello di
  // amministrazione, perche' si manifesta una volta sola, all'inizio, quando non c'e' ancora
  // nessuno che possa accorgersene.
  if (!io || (io.organizzazioni.length === 0 && !io.livello)) {
    return (
      <main className="avvio">
        <h1>Sei entrato, ma non appartieni ancora a nessuna organizzazione</h1>
        <p>
          Non è un errore: l'accesso identifica la persona, l'appartenenza decide che cosa vede, e
          finché non c'è non c'è niente da vedere. Chiedi a chi amministra l'organizzazione di
          aggiungere {io ? io.email : "il tuo indirizzo"} fra i membri.
        </p>
      </main>
    );
  }

  return (
    <Scrivania
      // La chiave la rimonta quando cambia l'organizzazione: immobile aperto, bozze, anteprime e
      // risposte ancora in volo appartengono all'archivio di prima e non devono comparire in un altro.
      key={organizzazione ?? ""}
      cliente={cliente}
      io={io}
      organizzazione={organizzazione}
      cambiaOrganizzazione={setOrganizzazione}
      area={area}
      setArea={setArea}
      rileggi={rileggi}
    />
  );
}

/**
 * La parte che esiste solo quando c'e' un'identita' e almeno un'appartenenza.
 *
 * Sta in un componente a parte perche' il suo hook dell'elenco non deve nemmeno essere costruito
 * finche' non si sa in quale organizzazione guardare: una chiamata all'elenco senza organizzazione
 * e' una richiesta che il server rifiuterebbe, e farla per poi ignorarla sarebbe un rifiuto nei
 * registri di esercizio che non corrisponde a nessun problema.
 */
function Scrivania({
  cliente,
  io,
  organizzazione,
  cambiaOrganizzazione,
  area,
  setArea,
  rileggi,
}: {
  cliente: Cliente;
  io: Io;
  organizzazione: string | null;
  cambiaOrganizzazione: (id: string) => void;
  area: string;
  setArea: (area: string) => void;
  rileggi: () => Promise<void>;
}) {
  const elenco = useImmobili(cliente, organizzazione);
  const [sceltoId, setSceltoId] = useState<string | null>(null);
  // Quante volte si e' aperto qualcosa. L'identificativo non basta a sapere se si e' rimasti li':
  // due immobili nuovi, uno dopo l'altro, sono entrambi senza.
  const aperture = useRef(0);
  const apri = useCallback((id: string | null) => {
    aperture.current += 1;
    setSceltoId(id);
  }, []);
  const [modificata, setModificata] = useState(false);
  // Lo spostamento chiesto e non ancora fatto, perche' farebbe perdere delle modifiche.
  const [inAttesa, setInAttesa] = useState<{ vai: () => void } | null>(null);

  // Ogni modo di lasciare la bozza passa di qui: cambiare immobile, area o organizzazione.
  const lascia = (vai: () => void) => {
    if (modificata) setInAttesa({ vai });
    else vai();
  };
  // Salvata la bozza, la domanda non ha piu' senso.
  useEffect(() => {
    if (!modificata) setInAttesa(null);
  }, [modificata]);

  const vaiAllArea = (chiave: string) => {
    if (chiave !== area) lascia(() => setArea(chiave));
  };

  const appartenenza = io.organizzazioni.find((o) => o.id === organizzazione) ?? null;
  const ruolo = appartenenza?.ruolo ?? "lettore";
  const puoScrivere = ruoloSufficiente(ruolo, "membro");

  const immobile = elenco.immobili.find((i) => i.id === sceltoId) ?? null;

  const salva = useCallback(
    async (corpo: ImmobileInviato) => {
      const apertura = aperture.current;
      const salvato = sceltoId
        ? await elenco.aggiorna(sceltoId, corpo)
        : await elenco.crea(corpo);
      // Solo se si sta ancora guardando quello: chi intanto ne ha aperto un altro ci resta.
      if (aperture.current === apertura) setSceltoId(salvato.id);
      return salvato;
    },
    [elenco, sceltoId],
  );

  const rimuovi = useCallback(async () => {
    if (!sceltoId) return;
    const apertura = aperture.current;
    await elenco.rimuovi(sceltoId);
    if (aperture.current === apertura) apri(null);
  }, [elenco, sceltoId, apri]);

  const proprieta: ProprietaSezione = {
    immobile,
    ruolo,
    salva,
    rimuovi: sceltoId ? rimuovi : null,
  };

  const catasto = useMemo<FonteCatasto | null>(
    () =>
      organizzazione && puoScrivere
        ? {
            cerca: (ricerca) => cliente.cercaParticelle(organizzazione, ricerca),
            leggi: (fid) => cliente.leggiParticella(organizzazione, fid),
          }
        : null,
    [cliente, organizzazione, puoScrivere],
  );

  const suAmministrazione = area === AMMINISTRAZIONE;

  return (
    <div className="guscio">
      <header className="testata">
        <h1>Valutazione immobili</h1>
        <div className="identita">
          {io.organizzazioni.length > 1 ? (
            <label>
              <span>Organizzazione</span>
              <select
                value={organizzazione ?? ""}
                onChange={(e) => {
                  const altra = e.target.value;
                  lascia(() => cambiaOrganizzazione(altra));
                }}
              >
                {io.organizzazioni.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.nome}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <span className="organizzazione">
              {io.organizzazioni[0]?.nome ?? "nessuna organizzazione"}
            </span>
          )}
          <span className="chi">
            {io.email}
            {appartenenza ? ` - ${NOME_RUOLO[appartenenza.ruolo]}` : ""}
            {io.livello ? ` - ${NOME_LIVELLO[io.livello]} della piattaforma` : ""}
          </span>
        </div>
      </header>

      <nav className="aree">
        {AREE.map((a) => (
          <button
            key={a.chiave}
            type="button"
            className={a.chiave === area ? "area scelta" : "area"}
            aria-current={a.chiave === area ? "page" : undefined}
            onClick={() => vaiAllArea(a.chiave)}
            title={a.descrizione}
          >
            {a.nome}
          </button>
        ))}
        <button
          type="button"
          className={suAmministrazione ? "area scelta amministra" : "area amministra"}
          aria-current={suAmministrazione ? "page" : undefined}
          onClick={() => vaiAllArea(AMMINISTRAZIONE)}
          title="Chi fa parte dell'organizzazione, e le organizzazioni che esistono"
        >
          Amministrazione
        </button>
      </nav>

      {inAttesa && (
        <DomandaBozza
          resta={() => setInAttesa(null)}
          prosegui={() => {
            setInAttesa(null);
            inAttesa.vai();
          }}
        />
      )}

      {suAmministrazione ? (
        <main>
          <SezioneAmministrazione
            cliente={cliente}
            organizzazione={organizzazione}
            ruolo={appartenenza?.ruolo ?? null}
            livello={io.livello}
            cambiate={rileggi}
          />
        </main>
      ) : !organizzazione ? (
        // Il ruolo predefinito, lettore, qui direbbe "sola lettura" a chi non ha nessun ruolo.
        <main>
          <section className="scheda">
            <h2>Nessuna organizzazione</h2>
            <p className="avviso">
              Non fai parte di nessuna organizzazione, quindi qui non c'è niente da vedere. Il
              livello di piattaforma non dà accesso agli immobili: per vederli serve essere fra i
              membri di un'organizzazione.
            </p>
          </section>
        </main>
      ) : (
      <SegnalaBozza.Provider value={setModificata}>
      <main className="scrivania">
        <Elenco
          immobili={elenco.immobili}
          sceltoId={sceltoId}
          caricamento={elenco.caricamento}
          errore={elenco.errore}
          puoCreare={puoScrivere}
          scegli={(id) => {
            // Un immobile nuovo si scrive solo nell'area Immobile: da un'altra il gesto vi porta.
            const altrove = id === null && area !== "immobile";
            if (id === sceltoId && !altrove) return;
            lascia(() => {
              apri(id);
              if (altrove) setArea("immobile");
            });
          }}
          ricarica={elenco.ricarica}
        />
        {area === "immobile" && <SezioneImmobile {...proprieta} catasto={catasto} />}
        {area === "costo" && <SezioneCosto {...proprieta} />}
        {area === "finanziamento" && <SezioneFinanziamento {...proprieta} />}
        {area === "reddito" && <SezioneReddito {...proprieta} />}
        {area === "decisione" && <SezioneDecisione {...proprieta} />}
        {/* Finche' l'elenco non c'e' il portafoglio lo crederebbe vuoto, e un'importazione
            ricreerebbe immobili che esistono gia'. L'avviso di errore lo mostra l'elenco. */}
        {area === "portafoglio" && (elenco.caricamento || elenco.errore) && (
          <section className="scheda">
            <h2>Portafoglio</h2>
            <p className="attesa">
              {elenco.errore ? "Serve l'elenco degli immobili, che non è arrivato." : "Caricamento..."}
            </p>
          </section>
        )}
        {area === "portafoglio" && !elenco.caricamento && !elenco.errore && (
          <SezionePortafoglio
            immobili={elenco.immobili}
            ruolo={ruolo}
            apri={(id) => {
              apri(id);
              setArea("immobile");
            }}
            crea={elenco.crea}
          />
        )}
      </main>
      </SegnalaBozza.Provider>
      )}
    </div>
  );
}

/** La domanda prima di perdere una bozza. Esc vale come restare, e chiudendosi rida' il fuoco. */
function DomandaBozza({ resta, prosegui }: { resta: () => void; prosegui: () => void }) {
  // Letto durante la prima resa, prima che autoFocus lo sposti: e' il controllo da cui si veniva.
  const [daDove] = useState(() => document.activeElement as HTMLElement | null);
  useEffect(
    () => () => {
      if (document.activeElement === document.body) daDove?.focus();
    },
    [daDove],
  );
  return (
    <div
      className="avviso domanda"
      role="alertdialog"
      aria-labelledby="domanda-bozza"
      onKeyDown={(e) => {
        if (e.key === "Escape") resta();
      }}
    >
      <p id="domanda-bozza">
        Ci sono modifiche non salvate: proseguendo vanno perse. Per tenerle resta qui e salva.
      </p>
      <span className="conferma-in-riga">
        {/* Il fuoco va sulla risposta che non fa danni, e porta la domanda sotto gli occhi. */}
        <button type="button" autoFocus onClick={resta}>
          Resta qui
        </button>
        <button type="button" className="pericolo" onClick={prosegui}>
          Prosegui senza salvare
        </button>
      </span>
    </div>
  );
}
