// I controlli che tutte le aree usano, in un posto solo.
//
// Non sono astrazioni: sono etichette con il loro campo, una riga di una lista di numeri e i due
// riquadri dei messaggi. Stanno qui perche' la seconda area li avrebbe riscritti identici, e
// perche' due di essi portano una decisione che non va ripetuta a mano: un campo percentuale
// mostra 3 e conserva 0,03, e un campo in euro rifiuta il valore non numerico invece di far
// entrare NaN nel calcolo, dove attraverserebbe ogni somma senza fallire e comparirebbe come un
// trattino in fondo a una colonna.

import { useEffect, useId, useState, type ReactNode } from "react";

import { ruoloSufficiente, type Ruolo } from "../condiviso/ruoli";

import type { Bozza } from "./bozza";

/**
 * Un campo con la sua etichetta e, sotto, il testo che lo spiega.
 *
 * Il testo di aiuto sta fuori dall'etichetta e non dentro, ed e' una correzione fatta il 14
 * settembre 2026 dopo che due prove non trovavano un campo per nome. Quando un `label` avvolge il
 * suo controllo, il nome accessibile del controllo diventa tutto il testo contenuto: con l'aiuto
 * dentro, il campo "Ruolo" si chiamava "Ruolo Tutto quello che fa un membro, piu' invitare e
 * revocare colleghi...". Non lo trovava una prova, e non lo trova nemmeno chi naviga con un
 * lettore di schermo, che se lo sente leggere per intero a ogni tabulazione.
 */
function Campo({ etichetta, controllo, nota }: { etichetta: string; controllo: ReactNode; nota?: ReactNode }) {
  return (
    <div className="campo">
      <label>
        <span>{etichetta}</span>
        {controllo}
      </label>
      {nota && <small>{nota}</small>}
    </div>
  );
}

export function CampoTesto({
  etichetta,
  valore,
  cambia,
  suggerimento,
  nota,
}: {
  etichetta: string;
  valore: string;
  cambia: (v: string) => void;
  suggerimento?: string;
  nota?: ReactNode;
}) {
  return (
    <Campo
      etichetta={etichetta}
      nota={nota}
      controllo={
        <input value={valore} placeholder={suggerimento} onChange={(e) => cambia(e.target.value)} />
      }
    />
  );
}

export function CampoNumero({
  etichetta,
  valore,
  cambia,
  passo = 1,
  minimo = 0,
  massimo,
  nota,
}: {
  etichetta: string;
  valore: number;
  cambia: (v: number) => void;
  passo?: number;
  minimo?: number;
  massimo?: number;
  nota?: ReactNode;
}) {
  return (
    <Campo
      etichetta={etichetta}
      nota={nota}
      controllo={
        <input
          type="number"
          min={minimo}
          max={massimo}
          step={passo}
          value={Number.isFinite(valore) ? valore : 0}
          onChange={(e) => {
            // Un campo numerico svuotato restituisce la stringa vuota, che diventerebbe NaN.
            // Zero e' la lettura corretta di un campo vuoto in questo dominio: un costo che non
            // si dichiara e' un costo che non c'e'.
            const letto = Number(e.target.value);
            cambia(Number.isFinite(letto) ? letto : 0);
          }}
        />
      }
    />
  );
}

/**
 * Da "-0,5" a -0,005. `null` e' il campo vuoto, `NaN` cio' che e' scritto e non si puo' usare,
 * perche' non e' un numero o sta fuori dai limiti: il primo puo' essere una scelta, il secondo no.
 */
export function leggiPercentuale(testo: string, minimo: number, massimo: number): number | null {
  const pulito = testo.trim().replace(",", ".");
  if (pulito === "") return null;
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(pulito)) return Number.NaN;
  const frazione = Number(pulito) / 100;
  return frazione >= minimo && frazione <= massimo ? frazione : Number.NaN;
}

function scriviPercentuale(frazione: number | null): string {
  if (frazione === null || !Number.isFinite(frazione)) return "";
  return String(Math.round(frazione * 1e8) / 1e6).replace(".", ",");
}

interface ProprietaPercentuale {
  /** La frazione conservata: 0,03 si mostra 3. `null` se il campo e' vuoto, `NaN` se non si legge. */
  frazione: number | null;
  /** Gli estremi sono frazioni anche loro. */
  minimo?: number;
  massimo?: number;
  cambia: (frazione: number | null) => void;
  /** Il nome del campo quando nessuna etichetta lo avvolge, come nella cella di una tabella. */
  nome?: string;
  id?: string;
}

/**
 * L'ingresso di una percentuale, uno solo per tutte le aree.
 *
 * Tiene il testo cosi' come lo si digita. Un campo numerico controllato non basta: riscrive con due
 * decimali cio' che si batte, e un 3,125% si leggerebbe 3,13 mentre il calcolo usa l'altro; e sul
 * segno meno restituisce vuoto, che diventava zero. Qui un valore che non si legge arriva a chi
 * ospita il campo come `NaN`: non e' uno zero, non e' il valore di prima, e `useBozza` non lo salva.
 */
export function IngressoPercentuale({
  frazione,
  minimo = 0,
  massimo = 1,
  cambia,
  nome,
  id,
}: ProprietaPercentuale) {
  const [testo, setTesto] = useState(() => scriviPercentuale(frazione));
  // Si guarda il valore e non il testo: un campo ricostruito da capo ha perso il testo, ma il valore
  // che blocca il salvataggio e' ancora li', e va mostrato dove.
  const scartato = frazione !== null && !(frazione >= minimo && frazione <= massimo);

  // Il testo segue il valore solo quando cambia da fuori: riscriverlo a ogni battitura
  // cancellerebbe la virgola appena digitata.
  useEffect(() => {
    if (!Object.is(leggiPercentuale(testo, minimo, massimo), frazione)) {
      setTesto(scriviPercentuale(frazione));
    }
  }, [frazione]);

  return (
    <>
      <input
        id={id}
        // Il tastierino dei decimali di un telefono non ha il segno meno.
        inputMode={minimo < 0 ? "text" : "decimal"}
        value={testo}
        aria-label={nome}
        aria-invalid={scartato}
        onChange={(e) => {
          setTesto(e.target.value);
          cambia(leggiPercentuale(e.target.value, minimo, massimo));
        }}
      />
      {scartato && (
        <small className="errore" role="alert">
          Scrivi un numero fra {scriviPercentuale(minimo)} e {scriviPercentuale(massimo)}.
        </small>
      )}
    </>
  );
}

type ConEtichetta<P> = Omit<P, "nome" | "id"> & { etichetta: string; nota?: ReactNode };

/** La percentuale che puo' mancare: il vuoto e' una risposta, per esempio nessuna offerta. */
export function CampoPercentualeFacoltativo({
  etichetta,
  nota,
  ...ingresso
}: ConEtichetta<ProprietaPercentuale>) {
  // L'etichetta non avvolge il campo, o il messaggio d'errore entrerebbe nel suo nome.
  const id = useId();
  return (
    <div className="campo">
      <label htmlFor={id}>
        <span>{etichetta}</span>
      </label>
      <IngressoPercentuale {...ingresso} id={id} />
      {nota && <small>{nota}</small>}
    </div>
  );
}

/**
 * La percentuale che serve al calcolo. Svuotarla non vale zero: un tasso a zero e' un mutuo
 * gratuito che nessuno ha offerto, e chi vuole zero lo scrive.
 */
export function CampoPercentuale({
  cambia,
  ...resto
}: Omit<ConEtichetta<ProprietaPercentuale>, "frazione" | "cambia"> & {
  frazione: number;
  cambia: (frazione: number) => void;
}) {
  return <CampoPercentualeFacoltativo {...resto} cambia={(v) => cambia(v ?? Number.NaN)} />;
}

export function CampoScelta<T extends string>({
  etichetta,
  valore,
  opzioni,
  cambia,
  nota,
}: {
  etichetta: string;
  valore: T;
  opzioni: readonly { valore: T; nome: string }[];
  cambia: (valore: T) => void;
  nota?: ReactNode;
}) {
  return (
    <Campo
      etichetta={etichetta}
      nota={nota}
      controllo={
        <select value={valore} onChange={(e) => cambia(e.target.value as T)}>
          {opzioni.map((o) => (
            <option key={o.valore} value={o.valore}>
              {o.nome}
            </option>
          ))}
        </select>
      }
    />
  );
}

export function Interruttore({
  etichetta,
  valore,
  cambia,
}: {
  etichetta: string;
  valore: boolean;
  cambia: (v: boolean) => void;
}) {
  return (
    <label className="interruttore">
      <input type="checkbox" checked={valore} onChange={(e) => cambia(e.target.checked)} />
      <span>{etichetta}</span>
    </label>
  );
}

/** Una riga della lista dei numeri calcolati. */
export function Voce({
  nome,
  valore,
  forte,
  segno,
}: {
  nome: string;
  valore: string;
  forte?: boolean;
  /** Colora il valore quando il suo segno e' l'informazione, come in un flusso di cassa. */
  segno?: "positivo" | "negativo";
}) {
  const classi = [forte ? "forte" : "", segno ?? ""].filter(Boolean).join(" ");
  return (
    <>
      <dt>{nome}</dt>
      <dd className={classi || undefined}>{valore}</dd>
    </>
  );
}

export function Errori({ errori }: { errori: readonly string[] }) {
  if (errori.length === 0) return null;
  return (
    <ul className="errori" role="alert">
      {errori.map((e) => (
        <li key={e}>{e}</li>
      ))}
    </ul>
  );
}

export function Conferma({ messaggio }: { messaggio: string | null }) {
  // Il contenitore c'e' anche vuoto: un lettore di schermo annuncia cio' che cambia dentro una
  // regione che conosce gia', non una regione che compare insieme al suo testo.
  return <div role="status">{messaggio && <p className="conferma">{messaggio}</p>}</div>;
}

/** Al posto di un'area che lavora su un immobile, quando nessuno e' aperto. */
export function SenzaImmobile({
  titolo,
  ruolo,
  children,
}: {
  titolo: string;
  ruolo: Ruolo;
  children?: ReactNode;
}) {
  return (
    <section className="scheda">
      <h2>{titolo}</h2>
      <p className="avviso">
        Scegli un immobile dall'elenco
        {ruoloSufficiente(ruolo, "membro") && ", oppure creane uno nell'area Immobile"}. {children}
      </p>
    </section>
  );
}

/**
 * La barra delle azioni in fondo a un'area, uguale in tutte.
 *
 * L'esito del salvataggio sta qui e non in cima alla scheda, che e' lunga: chi preme Salva deve
 * vedere il rifiuto senza andarlo a cercare.
 */
export function Azioni({
  puoScrivere,
  stato,
  nuovo = false,
  extra,
}: {
  puoScrivere: boolean;
  stato: Pick<Bozza<unknown>, "salvataggio" | "modificata" | "salva" | "errori" | "messaggio">;
  nuovo?: boolean;
  extra?: ReactNode;
}) {
  const { salvataggio, modificata, salva, errori, messaggio } = stato;
  return (
    <div className="azioni">
      <button type="button" onClick={salva} disabled={!puoScrivere || salvataggio}>
        {salvataggio ? "Salvataggio..." : nuovo ? "Crea immobile" : "Salva"}
      </button>
      {extra}
      {modificata && !salvataggio && <span className="non-salvato">modifiche non salvate</span>}
      <Conferma messaggio={messaggio} />
      <Errori errori={errori} />
    </div>
  );
}
