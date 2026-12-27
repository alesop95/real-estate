# -*- coding: utf-8 -*-
"""Particelle catastali, rischio e quotazioni per particella, dall'API di Zornade.

Il progetto sa già quanto vale una zona, perché legge la fornitura OMI, ma non sa
dire due cose che contano prima di fare un'offerta: in quale particella sta un
immobile, e su quale pericolosità sismica, idraulica e da frana quella particella
poggia. L'API di Zornade le risponde entrambe, e aggiunge l'andamento delle
quotazioni nel tempo che la fornitura del singolo semestre non può dare.

Due cose non le dà, e cercarle qui è tempo perso: la rendita catastale e gli
intestatari. Per quelle serve una visura, cioè il modulo `visura.py`.

Il servizio è di un terzo, richiede una chiave personale e non dà garanzie di
continuità, quindi tutto il resto del progetto deve funzionare senza. I dati non
sono documenti ufficiali: orientano la domanda da fare al tecnico, non la
sostituiscono.
"""

from __future__ import annotations

import http.client
import json
import math
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field

BASE = "https://api.zornade.com/api/v2"
VARIABILE_CHIAVE = "ZORNADE_API_KEY"
SITO = "https://zornade.com"
TIMEOUT_SECONDI = 45

# Il piano gratuito impone questa dicitura, visibile e con il collegamento, ovunque
# i dati compaiano. Come per l'attribuzione OMI è un obbligo assunto e non cortesia.
ATTRIBUZIONE = f"Dati elaborati da Zornade, {SITO}"

TENTATIVI = 3
ATTESA_MASSIMA_SECONDI = 60.0
"""Oltre questa attesa non si resta appesi: si dice quanto manca e si esce."""

PAGINA_MASSIMA = 100
MASSIMO_PAGINE = 10
MASSIMO_PARTICELLE = 300
"""Tetto alle particelle lette in una ricerca.

I termini del servizio vietano l'estrazione massiva, e chi cerca una casa ha un
foglio e una particella in mano: se la ricerca ne restituisce centinaia va
ristretta, non sfogliata.
"""

# Solo i blocchi che servono a chi compra. `omi` e `omi_history` sono alias
# deprecati di `valuation` e `valuation_history` e non si usano. `basic` porta il
# Comune, senza il quale il confronto con un annuncio non può accorgersi dell'errore.
BLOCCHI_SCHEDA = (
    "basic", "cadastral", "address", "risk", "subsidence", "valuation",
    "valuation_history", "coastal_erosion", "cultural_heritage",
)

# Latitudini e longitudini del territorio nazionale, con un margine:
# servono a riconoscere le coordinate scambiate prima di spendere una richiesta.
LATITUDINI = (35.0, 47.5)
LONGITUDINI = (6.0, 19.0)


class ZornadeErrore(RuntimeError):
    """Il servizio non ha dato una risposta utilizzabile."""

    def __init__(self, messaggio: str, codice: str = "", stato: int = 0) -> None:
        super().__init__(messaggio)
        self.codice = codice
        self.stato = stato


class ChiaveAssente(ZornadeErrore):
    """La chiave manca o non ha la forma attesa: non si è chiamato nessuno."""


class SenzaRinvii(urllib.request.HTTPRedirectHandler):
    """Rifiuta i reindirizzamenti invece di seguirli.

    `urllib` riporta le intestazioni della richiesta originale su quella nuova,
    qualunque sia l'host di destinazione: seguire un rinvio significherebbe
    consegnare la chiave a chi il rinvio indica. Restituendo None la risposta 3xx
    arriva a chi chiama come errore.
    """

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def apri_predefinito():
    """L'apertura di rete vera, sostituita nei test."""
    return urllib.request.build_opener(SenzaRinvii()).open


def testo(valore) -> str:
    """Testo di un servizio esterno, ripulito dai caratteri di controllo.

    Quello che arriva finisce in un terminale, dove una sequenza di escape non è
    testo ma un comando.
    """
    if valore is None:
        return ""
    if isinstance(valore, bool):
        return "sì" if valore else "no"
    return " ".join("".join(c if c.isprintable() else " " for c in str(valore)).split())


def numero(valore) -> float | None:
    """Un numero dal JSON, o None. Il None resta distinto dallo zero."""
    if isinstance(valore, bool) or valore is None:
        return None
    try:
        esito = float(valore)
    except (TypeError, ValueError):
        return None
    return esito if math.isfinite(esito) else None


def _dizionario(valore) -> dict:
    """Un blocco come dizionario: da una lista si prende la prima voce utile."""
    if isinstance(valore, dict):
        return valore
    if isinstance(valore, list):
        return next((v for v in valore if isinstance(v, dict) and v), {})
    return {}


def _elenco(valore) -> list[dict]:
    """Un blocco come lista di dizionari, che arrivi singolo, multiplo o vuoto."""
    if isinstance(valore, dict):
        return [valore] if valore else []
    if isinstance(valore, list):
        return [v for v in valore if isinstance(v, dict) and v]
    return []


# ---------------------------------------------------------------------------
# Dati
# ---------------------------------------------------------------------------

@dataclass
class Particella:
    """Una particella come la restituiscono la ricerca e la localizzazione."""

    fid: str
    etichetta: str = ""
    riferimento: str = ""
    comune: str = ""
    provincia: str = ""
    foglio: str = ""
    sezione: str = ""
    area_mq: float | None = None
    lat: float | None = None
    lng: float | None = None

    @classmethod
    def da_json(cls, d: dict) -> "Particella":
        comune = _dizionario(d.get("municipality"))
        centro = _dizionario(d.get("centroid"))
        return cls(
            fid=testo(d.get("fid")),
            etichetta=testo(d.get("label")),
            riferimento=testo(d.get("cadastral_reference")),
            comune=testo(d.get("municipality_name") or comune.get("name")),
            provincia=testo(comune.get("province")),
            foglio=testo(d.get("foglio")),
            sezione=testo(d.get("sezione")),
            area_mq=numero(d.get("area_m2")),
            lat=numero(centro.get("lat")),
            lng=numero(centro.get("lng")),
        )


@dataclass
class Elenco:
    """Particelle trovate, con quanto serve a sapere se l'elenco è completo."""

    particelle: list[Particella]
    totale: int | None = None
    completo: bool = True
    licenze: list[str] = field(default_factory=list)


@dataclass
class Valutazione:
    """Intervallo di zona per una tipologia, nel semestre corrente del servizio."""

    zona: str = ""
    zona_descrizione: str = ""
    fascia: str = ""
    tipologia: str = ""
    condizione: str = ""
    acquisto_min: float | None = None
    acquisto_max: float | None = None
    affitto_min: float | None = None
    affitto_max: float | None = None

    @property
    def acquisto_medio(self) -> float | None:
        if not (self.acquisto_min and self.acquisto_max):
            return None
        return (self.acquisto_min + self.acquisto_max) / 2


@dataclass
class Semestre:
    """Un punto della serie storica delle quotazioni."""

    semestre: str
    zona: str = ""
    acquisto_medio: float | None = None
    rendimento_lordo_pct: float | None = None


@dataclass
class Andamento:
    """Variazione fra il primo e l'ultimo semestre confrontabili."""

    da: str
    a: str
    variazione: float
    zona: str
    cambio_zona: bool
    """Vero se la serie contiene altre zone, che dal confronto sono escluse."""


@dataclass
class Segnalazione:
    """Un fatto che cambia una decisione d'acquisto, con che cosa farne."""

    peso: str
    """`grave` se va chiarito prima dell'offerta, `attenzione` se va messo in conto."""
    fatto: str
    cosa_fare: str


@dataclass
class Scheda:
    """La particella con i blocchi richiesti, conservati grezzi e letti con tolleranza."""

    particella: Particella
    blocchi: dict
    licenze: list[str] = field(default_factory=list)

    @property
    def rischio(self) -> dict:
        return _dizionario(self.blocchi.get("risk"))

    def livelli(self, chiave: str) -> list[str]:
        """I valori distinti di un indicatore di rischio, da tutte le voci del blocco.

        Se il blocco arriva a lista, leggerne solo la prima voce potrebbe mostrare una
        pericolosità bassa e tacere quella elevata che la segue.
        """
        valori = (testo(v.get(chiave)) for v in _elenco(self.blocchi.get("risk")))
        return list(dict.fromkeys(v for v in valori if v))

    @property
    def subsidenza(self) -> dict:
        return _dizionario(self.blocchi.get("subsidence"))

    @property
    def valutazioni(self) -> list[Valutazione]:
        esito = []
        for v in _elenco(self.blocchi.get("valuation")):
            acquisto, affitto = _dizionario(v.get("purchase")), _dizionario(v.get("rental"))
            esito.append(Valutazione(
                zona=testo(v.get("zone")),
                zona_descrizione=testo(v.get("zone_description")),
                fascia=testo(v.get("fascia")),
                tipologia=testo(v.get("property_type")),
                condizione=testo(v.get("condition")),
                acquisto_min=numero(acquisto.get("min_eur_m2")),
                acquisto_max=numero(acquisto.get("max_eur_m2")),
                affitto_min=numero(affitto.get("min_eur_m2")),
                affitto_max=numero(affitto.get("max_eur_m2")),
            ))
        return esito

    @property
    def storico(self) -> list[Semestre]:
        """La serie in ordine di tempo, qualunque sia l'ordine di arrivo."""
        blocco = self.blocchi.get("valuation_history")
        grezzi = _dizionario(blocco).get("semesters") if isinstance(blocco, dict) else blocco
        esito = []
        for s in _elenco(grezzi):
            acquisto = _dizionario(s.get("purchase"))
            medio = numero(acquisto.get("mid"))
            minimo, massimo = numero(acquisto.get("min")), numero(acquisto.get("max"))
            if medio is None and minimo and massimo:
                medio = (minimo + massimo) / 2
            esito.append(Semestre(
                semestre=testo(s.get("semester")),
                zona=testo(s.get("zone")),
                acquisto_medio=medio,
                rendimento_lordo_pct=numero(s.get("gross_yield_pct")),
            ))
        return sorted((s for s in esito if s.semestre), key=lambda s: _ordine(s.semestre))


def _ordine(semestre: str) -> tuple:
    """Chiave temporale di un semestre: 2025-1, 20251, 2025S1 e 1/2025 si equivalgono."""
    cifre = re.findall(r"\d+", semestre)
    unite = "".join(cifre)
    if len(cifre) == 2 and len(cifre[1]) == 4:
        unite = cifre[1] + cifre[0]
    return (unite, semestre)


def andamento(storico: list[Semestre]) -> Andamento | None:
    """Quanto è cambiata la quotazione media nella serie, a zona costante.

    Le zone OMI vengono ridisegnate. Confrontare il primo e l'ultimo semestre di una
    serie che ha cambiato zona misura il ridisegno e non il mercato, quindi si
    confrontano i soli semestri che stanno nella zona dell'ultimo.
    """
    utili = [s for s in storico if s.acquisto_medio]
    if len(utili) < 2:
        return None
    ultimo = utili[-1]
    stessa = [s for s in utili if s.zona == ultimo.zona]
    if len(stessa) < 2:
        return None
    primo = stessa[0]
    return Andamento(
        da=primo.semestre, a=ultimo.semestre,
        variazione=ultimo.acquisto_medio / primo.acquisto_medio - 1,
        zona=ultimo.zona, cambio_zona=len(stessa) < len(utili),
    )


PERICOLOSITA_IDRAULICA = {
    "HPH": ("elevata", "grave"),
    "MPH": ("media", "attenzione"),
    "LPH": ("bassa", "attenzione"),
}
PERICOLOSITA_FRANA = {
    "P4": ("molto elevata", "grave"),
    "P3": ("elevata", "grave"),
    "P2": ("media", "attenzione"),
    "P1": ("moderata", "attenzione"),
    "AA": ("area di attenzione", "attenzione"),
}


def segnalazioni(scheda: Scheda) -> list[Segnalazione]:
    """Ciò che nella scheda cambia una decisione d'acquisto.

    Il criterio è la conseguenza pratica e non la completezza. Un livello che il
    modulo non conosce si segnala com'è, perché scartarlo in silenzio farebbe
    leggere come assente un rischio dichiarato dalla fonte. La subsidenza non
    produce segnalazioni proprie: tradurre una velocità in un giudizio richiede una
    soglia, e qui non ce n'è una con una fonte.
    """
    esito: list[Segnalazione] = []

    for livello in map(str.upper, scheda.livelli("flood_level")):
        nome, peso = PERICOLOSITA_IDRAULICA.get(livello, ("di livello non riconosciuto", "attenzione"))
        esito.append(Segnalazione(
            peso, f"Pericolosità idraulica {nome} ({livello})",
            "leggere le norme del piano di bacino, chiedere gli allagamenti passati e "
            "un preventivo di polizza catastrofale prima dell'offerta",
        ))

    for livello in map(str.upper, scheda.livelli("landslide_level")):
        nome, peso = PERICOLOSITA_FRANA.get(livello, ("di livello non riconosciuto", "attenzione"))
        esito.append(Segnalazione(
            peso, f"Pericolosità da frana: {nome} ({livello})",
            "chiedere al tecnico i vincoli del piano di assetto idrogeologico, che possono "
            "limitare gli interventi futuri",
        ))

    for grezza in scheda.livelli("seismic_zone"):
        zona = re.search(r"(?<!\d)[1-4](?!\d)", grezza)
        if zona and zona.group() in "34":
            continue
        esito.append(Segnalazione(
            "attenzione",
            f"Zona sismica {zona.group()}, su una scala dove 1 è la più pericolosa" if zona
            else f"Zona sismica non riconosciuta ({grezza})",
            "chiedere epoca, tipo di struttura e interventi di miglioramento sismico",
        ))

    storia = andamento(scheda.storico)
    if storia and storia.variazione < 0:
        esito.append(Segnalazione(
            "attenzione",
            f"Quotazioni di zona scese del {abs(storia.variazione):.1%} fra {storia.da} e {storia.a}",
            "non mettere nel modello una rivalutazione che la zona non ha avuto",
        ))
    return sorted(esito, key=lambda s: s.peso != "grave")


# ---------------------------------------------------------------------------
# Cliente
# ---------------------------------------------------------------------------

SPIEGAZIONI = {
    "INVALID_PARAMS": "parametri non accettati",
    "OUT_OF_BOUNDS": "coordinate fuori dal territorio coperto",
    "BBOX_TOO_LARGE": "area richiesta troppo grande",
    "API_KEY_REQUIRED": "il servizio chiede una chiave",
    "INVALID_API_KEY": "chiave rifiutata: scaduta, revocata o copiata male",
    "INSUFFICIENT_SCOPE": "la chiave non è abilitata a questo dato",
    "NOT_FOUND": "nessun dato per questa richiesta",
    "RATE_LIMITED": "limite di richieste raggiunto",
    "TOO_MANY_ATTEMPTS": "troppi tentativi con una chiave non valida: non insistere",
    "QUERY_ERROR": "errore interno del servizio",
    "QUERY_TIMEOUT": "il servizio non ha risposto in tempo",
    "SERVICE_UNAVAILABLE": "servizio temporaneamente non disponibile",
}
RIPETIBILI = {"RATE_LIMITED", "QUERY_TIMEOUT", "SERVICE_UNAVAILABLE"}


def leggi_chiave(valore: str | None = None) -> str:
    """La chiave, dalla variabile d'ambiente, verificata nella sola forma.

    Il controllo qui non è pignoleria. Una chiave copiata con un a capo farebbe
    sollevare a `http.client` un errore che riporta per intero il valore
    dell'intestazione, cioè la chiave stessa a video. Il messaggio non la cita mai.
    """
    chiave = (os.environ.get(VARIABILE_CHIAVE, "") if valore is None else valore).strip()
    if not chiave:
        raise ChiaveAssente(
            f"manca la chiave: si crea su {SITO} e si mette nella variabile "
            f"d'ambiente {VARIABILE_CHIAVE}. La procedura è in docs/catasto-e-visure.md"
        )
    if not re.fullmatch(r"zrn_[!-~]{64}", chiave):
        raise ChiaveAssente(
            f"il valore di {VARIABILE_CHIAVE} non ha la forma attesa, cioè zrn_ seguito da 64 "
            "caratteri: probabilmente è stato copiato solo in parte"
        )
    return chiave


class ClienteZornade:
    """Le sole chiamate in lettura che servono a chi valuta un acquisto."""

    def __init__(self, chiave: str | None = None, apri=None, dormi=time.sleep) -> None:
        self._chiave_data = chiave
        self._apri = apri or apri_predefinito()
        self._dormi = dormi

    def __repr__(self) -> str:
        return f"ClienteZornade({BASE})"

    def _get(self, percorso: str, parametri: dict | None = None, autenticata: bool = True) -> dict:
        chiave = leggi_chiave(self._chiave_data) if autenticata else ""
        scelti = {k: v for k, v in (parametri or {}).items() if v not in (None, "")}
        url = f"{BASE}{percorso}" + (f"?{urllib.parse.urlencode(scelti)}" if scelti else "")
        for tentativo in range(1, TENTATIVI + 1):
            richiesta = urllib.request.Request(url, headers={
                "Accept": "application/json", "User-Agent": "valutazione-immobiliare/1.0",
            })
            if chiave:
                richiesta.add_unredirected_header("x-api-key", chiave)
            try:
                with self._apri(richiesta, timeout=TIMEOUT_SECONDI) as risposta:
                    corpo = json.loads(risposta.read().decode("utf-8"))
            except urllib.error.HTTPError as e:
                errore, attesa = _errore_http(e, chiave)
                e.close()
                if errore.codice not in RIPETIBILI or tentativo == TENTATIVI:
                    raise errore from None
                attesa = attesa if attesa is not None else 2.0 ** tentativo
                if attesa > ATTESA_MASSIMA_SECONDI:
                    raise ZornadeErrore(
                        f"{errore}. Il servizio chiede di aspettare {attesa:.0f} secondi: riprovare dopo",
                        errore.codice, errore.stato,
                    ) from None
                self._dormi(attesa)
                continue
            except ValueError:
                raise ZornadeErrore("il servizio ha risposto con un contenuto che non è JSON") from None
            except (OSError, http.client.HTTPException) as e:
                motivo = getattr(e, "reason", None) or e.__class__.__name__
                raise ZornadeErrore(f"api.zornade.com non raggiungibile: {testo(motivo)}") from None
            if not isinstance(corpo, dict):
                corpo = {"data": corpo}
            return corpo
        raise AssertionError("irraggiungibile")

    def stato(self) -> dict:
        """Raggiungibilità del servizio, senza usare la chiave e quindi senza provarla."""
        corpo = self._get("/health", autenticata=False)
        return _dizionario(corpo.get("data")) or corpo

    def cerca(self, comune: str, foglio: str = "", particella: str = "", sezione: str = "",
              massimo: int = MASSIMO_PARTICELLE) -> Elenco:
        """Particelle di un Comune, seguendo le pagine fino al tetto."""
        if not comune.strip():
            raise ZornadeErrore("il Comune è obbligatorio", "INVALID_PARAMS")
        trovate: list[Particella] = []
        fid_visti: set[str] = set()
        cursore, visti, totale, licenze, troncato = "", set(), None, [], False
        for _ in range(MASSIMO_PAGINE):
            corpo = self._get("/parcels/search", {
                "comune": comune.strip(), "foglio": foglio, "label": particella, "sezione": sezione,
                "limit": min(PAGINA_MASSIMA, massimo - len(trovate)), "cursor": cursore,
            })
            meta = _dizionario(corpo.get("meta"))
            pagina = [p for p in _particelle(corpo) if p.fid not in fid_visti]
            trovate.extend(pagina)
            fid_visti.update(p.fid for p in pagina)
            totale = _intero(meta.get("total"), totale)
            licenze = licenze or _licenze(meta)
            troncato = bool(meta.get("truncated"))
            cursore = meta.get("next_cursor") or ""
            # Un cursore già visto, o una pagina senza niente di nuovo che ne promette
            # un'altra, farebbero girare la ricerca all'infinito consumando la quota.
            if not cursore or not pagina or cursore in visti or len(trovate) >= massimo:
                break
            visti.add(cursore)
        completo = not (cursore or troncato) and (totale is None or totale <= len(trovate))
        return Elenco(trovate, totale, completo, licenze)

    def in_punto(self, lat: float, lng: float) -> Elenco:
        """La particella che contiene un punto."""
        if not (LATITUDINI[0] <= lat <= LATITUDINI[1] and LONGITUDINI[0] <= lng <= LONGITUDINI[1]):
            scambiate = (LATITUDINI[0] <= lng <= LATITUDINI[1] and LONGITUDINI[0] <= lat <= LONGITUDINI[1])
            raise ZornadeErrore(
                "coordinate fuori dall'Italia"
                + (": sembrano scambiate, la latitudine è quella fra 35 e 47" if scambiate else ""),
                "OUT_OF_BOUNDS",
            )
        corpo = self._get("/parcels/locate", {"lat": lat, "lng": lng})
        meta = _dizionario(corpo.get("meta"))
        trovate = _particelle(corpo)
        return Elenco(trovate, _intero(meta.get("total"), None), not meta.get("truncated"), _licenze(meta))

    def scheda(self, fid: str, blocchi: tuple[str, ...] = BLOCCHI_SCHEDA) -> Scheda:
        """Una particella con i blocchi richiesti."""
        fid = str(fid).strip()
        if not fid:
            raise ZornadeErrore("serve l'identificativo della particella", "INVALID_PARAMS")
        corpo = self._get(f"/parcels/{urllib.parse.quote(fid, safe='')}", {"include": ",".join(blocchi)})
        dati = _dizionario(corpo.get("data")) or {k: v for k, v in corpo.items() if k != "meta"}
        if not dati:
            raise ZornadeErrore(f"nessun dato per la particella {testo(fid)}", "NOT_FOUND")
        # I campi di base possono stare in radice oppure dentro `basic` o `cadastral`.
        base = {**_dizionario(dati.get("cadastral")), **_dizionario(dati.get("basic")),
                **{k: v for k, v in dati.items() if v is not None}}
        base.setdefault("fid", fid)
        return Scheda(Particella.da_json(base), dati, _licenze(_dizionario(corpo.get("meta"))))

    def cerca_via(self, via: str, comune: str = "", limite: int = 5) -> list[dict]:
        """Candidati per il nome di una via. Lo schema delle voci non è documentato."""
        if len(via.strip()) < 2:
            raise ZornadeErrore("servono almeno due caratteri del nome della via", "INVALID_PARAMS")
        corpo = self._get("/geocode/search", {"q": via.strip(), "city": comune.strip(), "limit": limite})
        return _voci(corpo)


def _voci(corpo: dict) -> list[dict]:
    """Le voci di una risposta a elenco, qualunque sia la chiave che le contiene."""
    dati = corpo.get("data")
    if isinstance(dati, dict) and "fid" not in dati:
        if all(v is None or v == [] for v in dati.values()):
            return []
        for valore in dati.values():
            if isinstance(valore, list) and any(isinstance(v, dict) for v in valore):
                return _elenco(valore)
    return _elenco(dati)


def _particelle(corpo: dict) -> list[Particella]:
    return [p for p in map(Particella.da_json, _voci(corpo)) if p.fid]


def _intero(valore, altrimenti: int | None) -> int | None:
    n = numero(valore)
    return altrimenti if n is None else int(n)


def _licenze(meta: dict) -> list[str]:
    """Le attribuzioni delle fonti originarie, che vanno riportate accanto al dato."""
    grezze = meta.get("licenses")
    if isinstance(grezze, dict):
        grezze = [f"{k}: {v}" if not isinstance(v, dict) else {"blocco": k, **v} for k, v in grezze.items()]
    elif not isinstance(grezze, list):
        grezze = [grezze] if grezze else []
    esito = []
    for voce in grezze:
        riga = (", ".join(testo(v) for v in voce.values() if isinstance(v, (str, int, float)))
                if isinstance(voce, dict) else testo(voce))
        if riga and riga not in esito:
            esito.append(riga)
    return esito


def _attesa(valore) -> float | None:
    """Secondi di attesa chiesti dal server. La forma a data si ignora: decide il ripiego."""
    n = numero(valore)
    return n if n is not None and n >= 0 else None


def _errore_http(e: urllib.error.HTTPError, chiave: str) -> tuple[ZornadeErrore, float | None]:
    """Traduce la risposta di errore, senza mai riportare la chiave."""
    if 300 <= e.code < 400:
        return ZornadeErrore(
            "il servizio ha risposto con un reindirizzamento, che non si segue per non "
            "consegnare la chiave a un altro indirizzo", "REDIRECT", e.code), None
    try:
        corpo = _dizionario(json.loads(e.read().decode("utf-8", errors="replace")))
    except (ValueError, OSError, http.client.HTTPException):
        corpo = {}
    codice = testo(corpo.get("error")).upper()
    if not codice and e.code == 503:
        codice = "SERVICE_UNAVAILABLE"

    def riportato(campo: str) -> str:
        # Prima si toglie la chiave e poi si accorcia: nell'ordine opposto il taglio
        # potrebbe spezzarla, e il pezzo rimasto non verrebbe riconosciuto.
        grezzo = testo(corpo.get(campo))
        return (grezzo.replace(chiave, "[chiave omessa]") if chiave else grezzo)[:300]

    pezzi = [SPIEGAZIONI.get(codice, f"il servizio ha risposto {e.code}"), riportato("message"), riportato("hint")]
    messaggio = ". ".join(p.rstrip(".") for p in pezzi if p)
    attesa = _attesa((e.headers or {}).get("Retry-After"))
    if attesa is None:
        attesa = _attesa(corpo.get("retry_after_seconds"))
    return ZornadeErrore(messaggio, codice, e.code), attesa
