// Il pannello dei dati di particella: si cerca, si sceglie, e cio' che si e' scelto resta con
// l'immobile fino al prossimo salvataggio.
//
// La ricerca non parte da sola mentre si digita: ogni richiesta consuma una quota che e' di tutti,
// e una particella si cerca una volta per immobile.

import { useEffect, useRef, useState } from "react";

import {
  leggiRicerca,
  type Particella,
  type SchedaParticella,
} from "../../condiviso/catasto";
import { CampoTesto, Voce } from "../../interfaccia/controlli";
import { euro, euroPreciso, numero, percentuale, quando } from "../../interfaccia/formato";
import type { FonteCatasto } from "../../interfaccia/sezione";

import { avvisiCatasto, posizionePrezzo, variazioneValori } from "./catasto-modello";

export function PannelloCatasto({
  comune,
  prezzoAlMq,
  scheda,
  fonte,
  scegli,
}: {
  comune: string;
  prezzoAlMq: number | null;
  scheda: SchedaParticella | null;
  /** Null quando chi guarda non puo' chiedere dati nuovi: restano leggibili quelli salvati. */
  fonte: FonteCatasto | null;
  scegli: (scheda: SchedaParticella) => void;
}) {
  const [foglio, setFoglio] = useState("");
  const [particella, setParticella] = useState("");
  const [trovate, setTrovate] = useState<Particella[] | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [attesa, setAttesa] = useState(false);
  const corsa = useRef(0);
  // Il pannello si rimonta a ogni immobile, ma la bozza in cui scrive no: una risposta che arriva
  // dopo metterebbe la particella di una casa sulla scheda di un'altra.
  useEffect(
    () => () => {
      corsa.current += 1;
    },
    [],
  );

  // Una risposta lenta non deve sovrascrivere quella di una domanda fatta dopo.
  const esegui = async (lavoro: () => Promise<() => void>) => {
    const mia = (corsa.current += 1);
    setAttesa(true);
    setErrore(null);
    try {
      const applica = await lavoro();
      if (corsa.current === mia) applica();
    } catch (e) {
      if (corsa.current === mia) setErrore(e instanceof Error ? e.message : "errore imprevisto");
    } finally {
      if (corsa.current === mia) setAttesa(false);
    }
  };

  const cerca = () => {
    if (!fonte) return;
    const { ricerca, errori } = leggiRicerca({ comune, foglio, particella });
    if (errori.length > 0) {
      setErrore(errori.join("; "));
      return;
    }
    void esegui(async () => {
      const elenco = await fonte.cerca(ricerca);
      return () => setTrovate(elenco);
    });
  };

  const leggi = (fid: string) => {
    if (!fonte) return;
    void esegui(async () => {
      const letta = await fonte.leggi(fid);
      return () => {
        scegli(letta);
        setTrovate(null);
      };
    });
  };

  const variazione = scheda ? variazioneValori(scheda) : null;

  return (
    <details className="catasto" open={scheda !== null}>
      <summary>Dati della particella</summary>
      <p className="fascia">
        Rischio del luogo e valori di zona, a partire da foglio e particella. Non sono documenti
        ufficiali e non sostituiscono la visura: qui non compaiono né la rendita né i proprietari.
      </p>

      {fonte && (
        <div className="catasto-ricerca">
          <CampoTesto etichetta="Foglio" valore={foglio} cambia={setFoglio} suggerimento="12" />
          <CampoTesto
            etichetta="Particella"
            valore={particella}
            cambia={setParticella}
            suggerimento="345"
          />
          <button type="button" onClick={cerca} disabled={attesa}>
            {attesa ? "Attendi" : "Cerca particella"}
          </button>
        </div>
      )}
      {errore && (
        <p className="avviso" role="alert">
          {errore}
        </p>
      )}
      {trovate && trovate.length === 0 && (
        <p className="nota">
          Nessuna particella con questi riferimenti nel comune di {comune}. Controlla foglio e
          particella sulla visura o nell'annuncio.
        </p>
      )}
      {trovate && trovate.length > 0 && (
        <ul className="catasto-trovate">
          {trovate.map((p) => (
            <li key={p.fid}>
              <button type="button" onClick={() => leggi(p.fid)} disabled={attesa}>
                {p.comune || comune}, foglio {p.foglio || foglio}, particella {p.particella}
                {p.superficie_mq !== null && ` (${numero(p.superficie_mq)} mq di suolo)`}
              </button>
            </li>
          ))}
        </ul>
      )}

      {scheda && (
        <div className="numeri">
          <dl>
            <Voce
              nome="Particella"
              valore={`foglio ${scheda.particella.foglio || "-"}, particella ${scheda.particella.particella || "-"}`}
            />
            {scheda.valori?.acquisto && (
              <Voce
                nome="Valori di zona, al mq"
                valore={`${euro(scheda.valori.acquisto.minimo)} - ${euro(scheda.valori.acquisto.massimo)}`}
              />
            )}
            {scheda.valori?.acquisto && prezzoAlMq !== null && (
              <Voce
                nome="Il prezzo richiesto"
                valore={`${euro(prezzoAlMq)} al mq, ${posizionePrezzo(prezzoAlMq, scheda.valori.acquisto)}`}
                forte
              />
            )}
            {scheda.valori?.affitto && (
              <Voce
                nome="Affitto di zona, al mq al mese"
                valore={`${euroPreciso(scheda.valori.affitto.minimo)} - ${euroPreciso(scheda.valori.affitto.massimo)}`}
              />
            )}
            {variazione && (
              <Voce
                nome={`Valori dal ${variazione.da} al ${variazione.a}`}
                valore={`${variazione.quota > 0 ? "+" : ""}${percentuale(variazione.quota)}`}
              />
            )}
          </dl>
          {scheda.valori && (
            <p className="nota">
              Zona {scheda.valori.zona || "-"}
              {scheda.valori.descrizione && `, ${scheda.valori.descrizione}`}. Valori riferiti a:{" "}
              {scheda.valori.tipologia || "tipologia non indicata"}
              {scheda.valori.stato && `, stato ${scheda.valori.stato.toLowerCase()}`}.
            </p>
          )}
          <ul className="catasto-avvisi">
            {avvisiCatasto(scheda).map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
          <p className="fonte">
            <a href="https://zornade.com" target="_blank" rel="noreferrer">
              Dati elaborati da Zornade
            </a>
            , letti il {quando(scheda.letta_il)}
            {scheda.fonti.length > 0 && `. Fonti: ${scheda.fonti.join("; ")}`}
          </p>
        </div>
      )}
    </details>
  );
}
