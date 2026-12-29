# -*- coding: utf-8 -*-
"""Il passaggio dei dati fra il registro locale, l'applicazione web e il workbook.

Le direzioni sono due. Dal registro verso l'applicazione, per non ridigitare gli immobili già
raccolti; dall'applicazione verso il workbook, per chi un file di Excel lo vuole ancora. In mezzo
c'è un solo formato, un documento JSON che l'applicazione sa scrivere e leggere.

Che cosa esce dal registro è una scelta e non una conversione. Restano su questa macchina il
prezzo obiettivo, che è la strategia di chi compra, e l'agenzia, il contatto e le note, che possono
contenere recapiti di terzi. Chi li vuole nell'applicazione li scrive lì, sapendo che lo sta
facendo.
"""

from __future__ import annotations

import datetime as _dt
import json
import math
import re
import warnings
from dataclasses import asdict
from pathlib import Path

from . import calcoli as C
from . import comuni as M
from . import parametri as P
from . import rischio as R
from .annunci import Annuncio

FORMATO = "valutazione-immobili"
VERSIONE = 1

# Gli stessi estremi di app/src/condiviso/immobile.ts: un documento che l'applicazione
# rifiuterebbe non va prodotto. La prova test_ponte.py li confronta con quel file.
STATI = ("da valutare", "in valutazione", "trattativa", "scartato", "acquistato")
FORMA_CATEGORIA = re.compile(r"^[A-C]/\d{1,2}$")
CATEGORIA_PREDEFINITA = "A/2"

# Oltre questi valori l'applicazione riporta un campo nel limite, e qui si fa lo stesso: un file
# importato con una morosità del 300% darebbe altrimenti un numero nell'applicazione e un altro nel
# workbook. È la tabella MASSIMI di app/src/condiviso/ipotesi.ts, confrontata da test_ponte.py.
MASSIMI: dict[str, dict[str, float]] = {
    "costo_operazione": {
        "provvigione_aliquota": 0.1,
        "notaio_compravendita": 20_000,
        "altri_costi": 100_000,
    },
    "finanziamento": {
        "importo": 10_000_000,
        "tasso_annuo": 0.2,
        "durata_anni": 50,
        "istruttoria": 10_000,
        "perizia": 10_000,
        "polizza_annua": 10_000,
        "notaio_atto_mutuo": 20_000,
    },
    "gestione": {
        "canone_mensile": 100_000,
        "canone_libero_mensile": 100_000,
        "mesi_sfitto_annui": 12,
        "morosita": 1,
        "condominio_annuo": 100_000,
        "quota_condominio_a_carico_proprietario": 1,
        "manutenzione_su_valore": 0.2,
        "assicurazione_annua": 100_000,
        "aliquota_imu": 0.02,
        "gestione_su_canone": 1,
        "ricavi_lordi_brevi_annui": 1_000_000,
        "costi_variabili_brevi": 1,
    },
    "simulatore": {
        "versamento_mensile": 100_000,
        "versamento_unico": 10_000_000,
        "surroga_costi": 100_000,
    },
    "analisi": {
        "canone_concordato_mensile": 100_000,
        "reddito_altro": 10_000_000,
    },
}


class DocumentoNonValido(ValueError):
    """Il file non è un documento dell'applicazione, o porta valori che non si possono usare."""


# ---------------------------------------------------------------------------
# Dal registro all'applicazione
# ---------------------------------------------------------------------------

def _titolo(a: Annuncio) -> str:
    descrizione = " ".join(p for p in (a.tipologia.strip(), a.indirizzo.strip() or a.comune.strip()) if p)
    return (descrizione or a.id or "Immobile")[:200]


def immobile_da_annuncio(a: Annuncio, verifiche_comunali: dict[str, M.Verifica] | None = None) -> tuple[dict, list[str]]:
    """Un annuncio nella forma dell'applicazione, con l'elenco di ciò che si è dovuto assumere."""
    assunti: list[str] = []

    categoria = a.categoria.strip().upper()
    if not FORMA_CATEGORIA.match(categoria):
        assunti.append(f"categoria {CATEGORIA_PREDEFINITA}, perché il registro " + ("ha un valore non riconosciuto" if categoria else "non la dichiara"))
        categoria = CATEGORIA_PREDEFINITA

    stato = a.stato.strip().lower()
    if stato not in STATI:
        stato = "da valutare"

    regime = {"nuova_costruzione": a.nuova_costruzione == "SI"}
    # Il vuoto del registro vuol dire "eredita", e nell'applicazione si eredita non scrivendo il campo.
    for campo in ("prima_casa", "venditore_impresa"):
        valore = getattr(a, campo)
        if valore in ("SI", "NO"):
            regime[campo] = valore == "SI"

    gestione: dict[str, float] = {}
    if a.canone_atteso_mese:
        gestione["canone_mensile"] = a.canone_atteso_mese
    if a.spese_condominio_anno:
        gestione["condominio_annuo"] = a.spese_condominio_anno
    else:
        assunti.append("spese condominiali predefinite, perché il registro non le ha")

    verifica = M.verifica_di(a.comune, verifiche_comunali or {}) if a.comune.strip() else None
    if verifica and verifica.aliquota_imu_altri is not None:
        gestione["aliquota_imu"] = verifica.aliquota_imu_altri
    else:
        assunti.append("aliquota IMU di base, perché quella del Comune non è stata verificata")

    ipotesi: dict = {
        "regime_acquisto": regime,
        "gestione": gestione,
        # Serve a riconoscere un immobile già importato, e a ritrovarne la riga.
        "registro": {"id": a.id, "data": a.data},
    }
    return {
        "titolo": _titolo(a),
        "comune": a.comune.strip()[:200],
        "indirizzo": a.indirizzo.strip()[:200],
        "prezzo": a.prezzo_richiesto,
        "superficie_mq": a.mq,
        "categoria": categoria,
        "rendita_catastale": a.rendita_catastale,
        "stato": stato,
        "ipotesi": ipotesi,
    }, assunti


def documento_da_registro(
    annunci: list[Annuncio],
    verifiche_comunali: dict[str, M.Verifica] | None = None,
    adesso: _dt.datetime | None = None,
) -> tuple[dict, dict[str, list[str]]]:
    """Il documento da importare nell'applicazione, e per ogni annuncio ciò che si è assunto."""
    immobili, assunti = [], {}
    for a in annunci:
        immobile, note = immobile_da_annuncio(a, verifiche_comunali)
        immobili.append(immobile)
        assunti[a.id] = note
    adesso = adesso or _dt.datetime.now(_dt.timezone.utc)
    return {
        "formato": FORMATO,
        "versione": VERSIONE,
        "esportato_il": adesso.isoformat(timespec="seconds"),
        "immobili": immobili,
    }, assunti


# ---------------------------------------------------------------------------
# Dall'applicazione al workbook
# ---------------------------------------------------------------------------

def leggi_documento(percorso: str | Path) -> list[dict]:
    """Gli immobili di un documento esportato dall'applicazione."""
    try:
        d = json.loads(Path(percorso).read_text(encoding="utf-8-sig"))
    except (OSError, UnicodeDecodeError) as e:
        raise DocumentoNonValido(f"file non leggibile: {e}") from e
    except json.JSONDecodeError as e:
        raise DocumentoNonValido("il file non è JSON") from e
    if not isinstance(d, dict) or d.get("formato") != FORMATO:
        raise DocumentoNonValido("non è un'esportazione dell'applicazione")
    if d.get("versione") != VERSIONE:
        raise DocumentoNonValido(f"versione {d.get('versione')!r} non riconosciuta: attesa {VERSIONE}")
    immobili = d.get("immobili")
    if not isinstance(immobili, list) or not all(isinstance(i, dict) for i in immobili):
        raise DocumentoNonValido("l'elenco degli immobili manca o è malformato")
    return immobili


def scegli(immobili: list[dict], chiave: str = "") -> dict:
    """L'immobile indicato per id o per parte del titolo; senza indicazione, l'unico che c'è."""
    if not chiave:
        trovati = immobili
    else:
        trovati = [i for i in immobili if i.get("id") == chiave] or [
            i for i in immobili if chiave.casefold() in str(i.get("titolo", "")).casefold()
        ]
    if len(trovati) == 1:
        return trovati[0]
    if not trovati:
        raise DocumentoNonValido("nessun immobile corrisponde" if chiave else "il documento non contiene immobili")
    titoli = "; ".join(str(i.get("titolo", "")) for i in trovati[:10])
    raise DocumentoNonValido(f"{len(trovati)} immobili possibili, indicane uno: {titoli}")


def _sezione(ipotesi: dict, chiave: str, predefiniti: dict) -> dict:
    """Una sezione con i predefiniti sotto, letta con la stessa tolleranza dell'applicazione."""
    d = ipotesi.get(chiave)
    d = d if isinstance(d, dict) else {}
    esito = {}
    for campo, base in predefiniti.items():
        v = d.get(campo)
        if isinstance(base, bool):
            esito[campo] = v if isinstance(v, bool) else base
        elif isinstance(base, (int, float)):
            buono = isinstance(v, (int, float)) and not isinstance(v, bool) and v == v and abs(v) != float("inf")
            v = v if buono else base
            massimo = MASSIMI.get(chiave, {}).get(campo)
            esito[campo] = v if massimo is None else min(max(v, 0), massimo)
        else:
            esito[campo] = v if isinstance(v, str) else base
    return esito


def regime_nel_workbook(regime: str) -> tuple[str, str]:
    """Il regime come lo scrive il workbook, con l'avviso quando non è lo stesso regime.

    Il foglio Locazione ne ammette quattro e l'applicazione sei: le due brevi sono una colonna
    sola, e le distingue la cella `unita_breve` che scrive `valori_per_workbook`. Un valore
    che il foglio non riconosce non darebbe errore: cadrebbe nella colonna della locazione breve.
    """
    if regime.startswith("breve"):
        return "breve", ""
    if regime == "irpef_concordato":
        return "irpef_ordinario", (
            "il workbook non ha l'IRPEF con canone concordato: è stata scelta l'IRPEF ordinaria "
            "sul canone concordato, che paga più imposte"
        )
    return regime, ""


def _intero(v: float, minimo: int, massimo: int) -> int:
    # La metà si arrotonda in su, come fa l'applicazione: `round` la porterebbe al pari.
    return min(max(math.floor(v + 0.5), minimo), massimo)


def _analisi_per_workbook(ipotesi: dict) -> dict[str, object]:
    """Le ipotesi sul futuro e la loro incertezza, cioè la sezione che scrive l'area Decisione."""
    a = _sezione(ipotesi, "analisi", asdict(R.IpotesiDecisione()))
    return {
        "orizzonte": _intero(a["orizzonte_anni"], 1, C.ORIZZONTE_MASSIMO_ANNI),
        "riv_immobile": a["rivalutazione_immobile"],
        "infl": a["inflazione"],
        "indicizzazione": a["indicizzazione_canone"],
        "canone_alternativo": a["canone_alternativo_mensile"],
        "rend_obiettivo": a["rendimento_obiettivo"],
        "costi_vendita": a["costi_vendita"],
        "rend_port": a["rendimento_portafoglio"],
        "tasso_sconto": a["tasso_sconto"],
        "reddito_altro": a["reddito_altro"],
        "abitazione_principale": _si_no(a["abitazione_principale"]),
        **{campo: a[campo] for campo in asdict(R.Incertezze()) if campo != "correlazione"},
        # Il foglio ne prende la radice, e fuori da questi estremi darebbe un errore.
        "corr_scenario": min(max(a["correlazione"], 0.0), 1.0),
    }


def _simulatore_per_workbook(ipotesi: dict) -> dict[str, object]:
    """Il percorso del tasso e i rimborsi volontari. La surroga il workbook non la modella."""
    s = _sezione(ipotesi, "simulatore", {
        k: v for k, v in asdict(C.IpotesiSimulatore()).items() if k not in ("gradini", "surroga_tasso_annuo")
    })
    d = ipotesi.get("simulatore")
    grezzi = d.get("gradini") if isinstance(d, dict) else None
    punti = MASSIMI["finanziamento"]["tasso_annuo"]
    gradini = []
    for g in grezzi if isinstance(grezzi, list) else []:
        g = _sezione({"g": g}, "g", {"dal_mese": 0, "variazione": 0.0})
        if g["dal_mese"] >= 1:
            gradini.append({**g, "variazione": min(max(g["variazione"], -punti), punti)})
    valori: dict[str, object] = {
        "sim_convenzione": s["conversione"] if s["conversione"] in ("banca", "composta") else "banca",
        "sim_effetto": "riduci rata" if s["effetto"] == "riduci_rata" else "riduci durata",
        "sim_extra_mese": s["versamento_mensile"],
        "sim_extra_unico": s["versamento_unico"],
        "sim_extra_mese_unico": _intero(s["mese_versamento_unico"], 1, C.MESI_MASSIMI_SIMULAZIONE),
    }
    # Le righe non usate si svuotano: un gradino rimasto da prima varrebbe come dichiarato.
    for n in range(1, C.GRADINI_MASSIMI + 1):
        g = gradini[n - 1] if n <= len(gradini) else None
        valori[f"sim_gradino_mese_{n}"] = math.floor(g["dal_mese"] + 0.5) if g else None
        valori[f"sim_gradino_variazione_{n}"] = g["variazione"] if g else None
    return valori


def _si_no(v: bool) -> str:
    return "SI" if v else "NO"


def valori_per_workbook(immobile: dict) -> dict[str, object]:
    """I valori delle celle di input, per nome definito."""
    ipotesi = immobile.get("ipotesi")
    ipotesi = ipotesi if isinstance(ipotesi, dict) else {}
    acquirente = C.Acquirente()
    regime = _sezione(ipotesi, "regime_acquisto", {
        "venditore_impresa": False,
        "nuova_costruzione": False,
        "prima_casa": acquirente.prima_casa,
        "prezzo_valore": acquirente.prezzo_valore,
    })
    costi = _sezione(ipotesi, "costo_operazione", {
        "provvigione_aliquota": P.COSTI.provvigione_agenzia_tipica,
        "notaio_compravendita": (P.COSTI.notaio_compravendita_min + P.COSTI.notaio_compravendita_max) / 2,
        "altri_costi": 0.0,
    })
    f = _sezione(ipotesi, "finanziamento", asdict(C.Finanziamento()))
    g = _sezione(ipotesi, "gestione", asdict(C.Gestione()))
    if g["regime"] not in C.REGIMI:
        g["regime"] = C.Gestione().regime
    libero = _sezione(ipotesi, "gestione", {"canone_libero_mensile": 0.0})["canone_libero_mensile"]

    def numero(campo: str) -> float:
        v = immobile.get(campo)
        return v if isinstance(v, (int, float)) and not isinstance(v, bool) else 0

    # Il workbook tiene due canoni, libero e concordato; l'applicazione quello del regime scelto e,
    # se dichiarato, l'altro. Ciò che manca si ricava con lo sconto tipico dei parametri.
    concordato = _sezione(ipotesi, "analisi", {"canone_concordato_mensile": 0.0})["canone_concordato_mensile"]
    sconto = 1 - P.LOCAZIONE.sconto_canone_concordato
    if g["regime"].endswith("concordato"):
        canone_concordato = g["canone_mensile"]
        # La colonna dell'IRPEF ordinaria legge il canone libero: con quel ripiego deve trovarci
        # il canone vero, cioè il concordato, e non uno più alto che nessuno incassa.
        if g["regime"].startswith("irpef"):
            canone_libero = canone_concordato
        else:
            canone_libero = libero if libero > 0 else canone_concordato / sconto
    else:
        canone_libero = g["canone_mensile"]
        canone_concordato = concordato if concordato > 0 else canone_libero * sconto

    prezzo = numero("prezzo")
    return {
        "riferimento_immobile": str(immobile.get("titolo", "")),
        "comune": str(immobile.get("comune", "")),
        "mq": numero("superficie_mq"),
        "categoria": str(immobile.get("categoria", "")),
        "rendita": numero("rendita_catastale"),
        "prezzo_richiesto": prezzo,
        "prezzo": prezzo,
        "da_impresa": _si_no(regime["venditore_impresa"]),
        "nuova_costruzione": _si_no(regime["nuova_costruzione"]),
        "prima_casa": _si_no(regime["prima_casa"]),
        "usa_prezzo_valore": _si_no(regime["prezzo_valore"]),
        "provv_pct": costi["provvigione_aliquota"],
        "notaio_cv": costi["notaio_compravendita"],
        "altri_costi": costi["altri_costi"],
        "mutuo_importo": f["importo"],
        "tasso": f["tasso_annuo"],
        "durata": _intero(f["durata_anni"], 0, MASSIMI["finanziamento"]["durata_anni"]),
        "istruttoria": f["istruttoria"],
        "perizia": f["perizia"],
        "notaio_mutuo": f["notaio_atto_mutuo"],
        "polizza_importo": f["polizza_annua"],
        "canone_mese": canone_libero,
        "canone_conc_mese": canone_concordato,
        "ricavi_brevi": g["ricavi_lordi_brevi_annui"],
        "mesi_sfitto": g["mesi_sfitto_annui"],
        "morosita_pct": g["morosita"],
        "condominio": g["condominio_annuo"],
        "quota_condominio": g["quota_condominio_a_carico_proprietario"],
        "manut_pct": g["manutenzione_su_valore"],
        "assicurazione": g["assicurazione_annua"],
        "imu_aliquota": g["aliquota_imu"],
        "gestione_pct": g["gestione_su_canone"],
        "costi_brevi_pct": g["costi_variabili_brevi"],
        "regime_scelto": regime_nel_workbook(g["regime"])[0],
        "unita_breve": "successiva" if g["regime"] == "breve_altre_unita" else "prima",
        **_analisi_per_workbook(ipotesi),
        **_simulatore_per_workbook(ipotesi),
    }


def _avviso_canone_ripreso(immobile: dict) -> str:
    """Il segno che l'applicazione mette su un canone copiato dall'altra forma di contratto."""
    ipotesi = immobile.get("ipotesi")
    gestione = ipotesi.get("gestione") if isinstance(ipotesi, dict) else None
    ripreso = gestione.get("canone_ripreso") if isinstance(gestione, dict) else None
    if ripreso not in ("canone_libero", "canone_concordato"):
        return ""
    forma, altra = ("libero", "concordato") if ripreso == "canone_libero" else ("concordato", "libero")
    return (
        f"il canone {forma} è copiato da quello {altra} e nessuno lo ha dichiarato: il workbook non "
        "ha dove segnarlo, e il confronto fra i regimi va letto sapendolo"
    )


def riempi_workbook(immobile: dict, percorso_workbook: str | Path) -> dict[str, object]:
    """Scrive nel workbook i valori di un immobile dell'applicazione, per nome definito.

    Tiene i due presidi di `annunci.precompila_workbook`: un nome che non esiste più ferma tutto, e
    una cella che contiene una formula non si sovrascrive mai. Qui la seconda condizione ferma tutto
    anch'essa, perché un workbook riempito a metà mostrerebbe numeri di due immobili diversi.
    """
    from openpyxl import load_workbook

    wb = load_workbook(percorso_workbook)
    valori = valori_per_workbook(immobile)
    celle = {}
    for nome in valori:
        if nome not in wb.defined_names:
            raise DocumentoNonValido(f"il nome {nome!r} non esiste nel workbook: il generatore è cambiato")
        destinazioni = list(wb.defined_names[nome].destinations)
        foglio, coordinata = destinazioni[0]
        cella = wb[foglio][coordinata]
        if len(destinazioni) != 1 or (isinstance(cella.value, str) and cella.value.startswith("=")):
            raise DocumentoNonValido(f"{nome!r} non punta a una cella di input")
        celle[nome] = cella
    for nome, valore in valori.items():
        celle[nome].value = valore
        # Un titolo che comincia per "=" deve restare un titolo: il testo arriva da un'altra
        # persona, e senza questa riga Excel lo eseguirebbe come formula.
        if isinstance(valore, str):
            celle[nome].data_type = "s"
    wb.save(percorso_workbook)
    avviso = _avviso_canone_ripreso(immobile)
    if avviso:
        warnings.warn(avviso, stacklevel=2)
    return valori
