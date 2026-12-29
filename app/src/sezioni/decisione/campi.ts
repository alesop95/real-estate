// I campi che si compilano in quest'area: etichetta, intervallo ammesso e testo di aiuto.
//
// Stanno in una tabella perche' l'intervallo serve due volte, al controllo della bozza e al
// messaggio che lo spiega. Gli estremi non sono opinioni sul mercato: fermano i refusi, come un
// 300% scritto al posto di un 3%, prima che diventino un numero plausibile in fondo alla pagina.

import { ORIZZONTE_MASSIMO_ANNI } from "../../motore/parametri.generati";

import type { CampoNumerico } from "./tipi";

export interface Campo {
  chiave: CampoNumerico;
  etichetta: string;
  /** Gli estremi sono nell'unita' conservata: 0,2 e' il 20%. */
  minimo: number;
  massimo: number;
  percentuale: boolean;
  intero?: boolean;
  passo: number;
  nota?: string;
}

const quota = (
  chiave: CampoNumerico,
  etichetta: string,
  minimo: number,
  massimo: number,
  nota?: string,
): Campo => ({ chiave, etichetta, minimo, massimo, percentuale: true, passo: 0.1, nota });

export const GRUPPI: readonly { titolo: string; campi: readonly Campo[] }[] = [
  {
    titolo: "Il futuro che ipotizzi",
    campi: [
      {
        chiave: "orizzonte_anni",
        etichetta: "Orizzonte, in anni",
        minimo: 1,
        massimo: ORIZZONTE_MASSIMO_ANNI,
        percentuale: false,
        intero: true,
        passo: 1,
        nota: "Dopo quanti anni si immagina di vendere.",
      },
      quota(
        "rivalutazione_immobile",
        "Rivalutazione annua dell'immobile",
        -0.2,
        0.2,
        "Può essere negativa, per un calo.",
      ),
      quota("inflazione", "Inflazione annua", -0.05, 0.2, "Nella proiezione fa crescere i costi; nel confronto con l'affitto, i costi e il canone che pagheresti."),
      quota(
        "indicizzazione_canone",
        "Indicizzazione annua del canone",
        0,
        0.2,
        "Con la cedolare secca l'aggiornamento del canone non si può chiedere: lascia zero.",
      ),
      quota("costi_vendita", "Costi di vendita, sul valore finale", 0, 0.5),
    ],
  },
  {
    titolo: "Con che cosa lo confronti",
    campi: [
      quota(
        "rendimento_obiettivo",
        "Rendimento netto obiettivo",
        0,
        0.5,
        "Decide il prezzo massimo: è la soglia sotto cui per te l'operazione non vale.",
      ),
      quota("rendimento_portafoglio", "Rendimento lordo del portafoglio alternativo", 0, 0.3),
      quota("tasso_sconto", "Tasso di sconto", 0, 0.3, "Riporta a oggi i flussi futuri, nel VAN."),
      {
        chiave: "canone_alternativo_mensile",
        etichetta: "Canone mensile se restassi in affitto",
        minimo: 0,
        massimo: 100_000,
        percentuale: false,
        passo: 50,
        nota: "Per una casa equivalente a questa, comprese le spese condominiali che rimborseresti da inquilino. A zero il confronto fra comprare e affittare non si mostra.",
      },
    ],
  },
  {
    titolo: "Quanto sono incerte le ipotesi",
    campi: [
      quota(
        "vol_canone",
        "Incertezza sul canone",
        0,
        1,
        "Il 10% significa che due volte su tre il canone vero sta fra il 90% e il 110% di quello ipotizzato.",
      ),
      {
        chiave: "vol_sfitto",
        etichetta: "Incertezza sullo sfitto, in mesi",
        minimo: 0,
        massimo: 12,
        percentuale: false,
        passo: 0.5,
      },
      quota("vol_tasso", "Incertezza sul tasso", 0, 0.1, "Zero per un tasso fisso, che è certo. Per un variabile va dichiarata, altrimenti il tasso resta fermo."),
      quota("vol_rivalutazione", "Incertezza sulla rivalutazione annua", 0, 0.5),
      quota(
        "prob_morosita_grave",
        "Probabilità annua di morosità grave",
        0,
        1,
        "Non il ritardo, ma l'inquilino che smette di pagare e va sfrattato.",
      ),
      {
        chiave: "mesi_persi_morosita",
        etichetta: "Mesi di canone persi con la morosità grave",
        minimo: 0,
        massimo: 60,
        percentuale: false,
        passo: 1,
      },
      quota(
        "correlazione",
        "Correlazione fra le variabili",
        0,
        1,
        "Quanto gli eventi sfavorevoli arrivano insieme. È una convenzione, non una stima: muovila e guarda se le conclusioni tengono.",
      ),
    ],
  },
];

export const CAMPI: readonly Campo[] = GRUPPI.flatMap((g) => g.campi);
