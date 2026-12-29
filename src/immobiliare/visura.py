# -*- coding: utf-8 -*-
"""Visure catastali dal proprio servizio `visura-api`, in esecuzione sulla macchina.

La rendita catastale è il dato che manca a quasi ogni annuncio e che blocca di più:
senza, il prezzo-valore non si calcola e le imposte di registro sono un'ipotesi.
Nessuna fonte aperta la pubblica. La danno la visura chiesta all'agenzia e SISTER, il
portale dell'Agenzia delle Entrate, che si consulta con la propria identità.

`visura-api` è un programma di terzi, https://github.com/zornade/visura-api, che
guida SISTER con le credenziali di chi lo esegue. Questo modulo gli parla in HTTP
come a un processo separato: non ne contiene codice, che è sotto AGPL-3.0, e non
vede mai le credenziali, che restano nella configurazione di quel programma.

Il servizio vive sulla macchina di chi lo usa e non va mai reso raggiungibile
dall'applicazione web: farebbe interrogare il catasto a nome di una persona da
chiunque abbia un accesso.
"""

from __future__ import annotations

import http.client
import ipaddress
import json
import os
import re
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field

from .zornade import SenzaRinvii, testo

VARIABILE_URL = "VISURA_API_URL"
VARIABILE_CHIAVE = "VISURA_API_KEY"
URL_PREDEFINITO = "http://localhost:8000"
PROGETTO = "https://github.com/zornade/visura-api"
TIMEOUT_SECONDI = 30

ATTESA_PREDEFINITA = 300.0
INTERVALLO_PREDEFINITO = 5.0

NESSUNA_CORRISPONDENZA = "NESSUNA CORRISPONDENZA TROVATA"

AVVISO_INTESTATI = (
    "Gli intestatari sono dati personali di terzi. Servono a una verifica sola, cioè che chi "
    "vende sia chi risulta proprietario e in quale quota. Escono solo a video, salvo --salva che li "
    "scrive sotto _notes/visure, non entrano nel registro degli annunci e non vanno inoltrati."
)


class VisuraErrore(RuntimeError):
    """Il servizio locale non ha dato una risposta utilizzabile."""

    def __init__(self, messaggio: str, stato: int = 0) -> None:
        super().__init__(messaggio)
        self.stato = stato


class TempoScaduto(VisuraErrore):
    """La richiesta è ancora in lavorazione. Porta gli identificativi per riprenderla."""

    def __init__(self, messaggio: str, in_sospeso: list[str]) -> None:
        super().__init__(messaggio)
        self.in_sospeso = in_sospeso


def apri_predefinito():
    """L'apertura di rete vera, sostituita nei test.

    I proxy di sistema si escludono: una richiesta diretta alla propria macchina
    porta dati catastali e una chiave, e non deve passare da nessun altro.
    """
    return urllib.request.build_opener(urllib.request.ProxyHandler({}), SenzaRinvii()).open


def indirizzo_valido(url: str) -> str:
    """L'indirizzo del servizio, rifiutato se manderebbe dati in chiaro sulla rete."""
    pezzi = urllib.parse.urlsplit(url.strip())
    try:
        host, _ = (pezzi.hostname or "").lower(), pezzi.port
    except ValueError:
        raise VisuraErrore(f"{VARIABILE_URL}: porta non valida") from None
    if pezzi.scheme not in ("http", "https") or not host:
        raise VisuraErrore(f"{VARIABILE_URL}: serve un indirizzo http o https, per esempio {URL_PREDEFINITO}")
    if pezzi.username or pezzi.password or pezzi.query or pezzi.fragment:
        raise VisuraErrore(f"{VARIABILE_URL}: l'indirizzo non deve contenere credenziali né parametri")
    if pezzi.scheme == "http" and not _locale(host):
        raise VisuraErrore(
            f"{VARIABILE_URL}: {testo(host)} non è questa macchina e la connessione sarebbe in chiaro. "
            "Il servizio si esegue in locale, oppure si raggiunge in https"
        )
    return urllib.parse.urlunsplit((pezzi.scheme, pezzi.netloc, pezzi.path.rstrip("/"), "", ""))


def _locale(host: str) -> bool:
    if host == "localhost":
        return True
    try:
        return ipaddress.ip_address(host).is_loopback
    except ValueError:
        return False


# ---------------------------------------------------------------------------
# Lettura dei valori
# ---------------------------------------------------------------------------

def rendita(valore) -> float | None:
    """La rendita in euro da come la scrive una visura, o None se non è leggibile.

    Il None è diverso da zero ed è il punto della funzione: una rendita illeggibile
    trasformata in zero, o letta con le migliaia al posto dei decimali, produce
    imposte plausibili e false. Nei casi ambigui si rinuncia. Le visure più vecchie
    riportano accanto anche il valore in lire, che non va mai preso per euro.
    """
    if isinstance(valore, bool) or valore is None:
        return None
    if isinstance(valore, (int, float)):
        return float(valore) if 0 <= valore < 1e12 else None
    grezzo = testo(valore)
    if re.search(r"-\s*\d", grezzo):
        return None
    # Uno spazio fra le migliaia spezzerebbe il numero: di "Euro 1 234,56" resterebbe 1.
    if re.search(r"(?<![\d.,])\d{1,3}(?:\s\d{3})+(?!\d)", grezzo):
        return None
    unita = r"(euro|eur|€|lire|£|₤|(?<![^\W\d_])(?:lit|itl|l)(?![^\W\d_])\.?)"
    cifra = r"(\d[\d.,']*)"
    prima_unita, prima_cifra = re.search(unita, grezzo, re.IGNORECASE), re.search(r"\d", grezzo)
    if prima_unita and prima_cifra:
        # Con due importi accanto conta da che lato sta l'unità: in "Lire 700.000 Euro
        # 361,52" il numero che precede Euro è quello in lire.
        if prima_unita.start() < prima_cifra.start():
            coppie = re.findall(unita + r"[\s:.=]*" + cifra, grezzo, re.IGNORECASE)
        else:
            coppie = [(u, n) for n, u in re.findall(cifra + r"\s*" + unita, grezzo, re.IGNORECASE)]
        gruppi = [n for u, n in coppie if u.casefold() in ("euro", "eur", "€")]
    else:
        # Una sigla che non si riconosce può essere un'altra valuta o un altro reddito.
        solo = re.fullmatch(r"(?:rendita(?: catastale)?[\s:.=]*)?" + cifra, grezzo, re.IGNORECASE)
        gruppi = [solo.group(1)] if solo else []
    if len(gruppi) != 1:
        return None
    cifre = gruppi[0]
    cifre = cifre.rstrip(".,'").replace("'", "")

    if "," in cifre and "." in cifre:
        decimale = max(cifre, key=lambda c: cifre.rfind(c) if c in ",." else -1)
        migliaia = "." if decimale == "," else ","
        intero, _, coda = cifre.rpartition(decimale)
        if not (re.fullmatch(rf"\d{{1,3}}(?:{re.escape(migliaia)}\d{{3}})+", intero) and re.fullmatch(r"\d{1,2}", coda)):
            return None
        return float(f"{intero.replace(migliaia, '')}.{coda}")
    if "," in cifre:
        intero, _, coda = cifre.rpartition(",")
        # Tre cifre dopo l'unica virgola: migliaia all'inglese o un refuso, non si sa.
        return float(f"{intero}.{coda}") if intero.isdecimal() and re.fullmatch(r"\d{1,2}", coda) else None
    if "." in cifre:
        if re.fullmatch(r"\d{1,3}(?:\.\d{3})+", cifre):
            return float(cifre.replace(".", ""))
        return float(cifre) if re.fullmatch(r"\d+\.\d{1,2}", cifre) else None
    return float(cifre)


def categoria(valore) -> str:
    """La categoria nella forma del progetto, A/3, anche da A03 o A3. Vuota se non lo è."""
    trovata = re.fullmatch(r"([A-F])\s*/?\s*0*(\d{1,2})", testo(valore).upper())
    return f"{trovata.group(1)}/{trovata.group(2)}" if trovata else ""


def stesso_nome(a: str, b: str) -> bool:
    """Confronto fra nomi di Comune: il catasto scrive `FORLI'` dove altri scrivono Forlì."""
    def piatto(s: str) -> str:
        scomposto = unicodedata.normalize("NFD", s.casefold())
        return "".join(c for c in scomposto if c.isalnum())
    return piatto(a) == piatto(b)


@dataclass
class Immobile:
    """Un'unità immobiliare come risulta in visura."""

    foglio: str = ""
    particella: str = ""
    subalterno: str = ""
    categoria: str = ""
    classe: str = ""
    consistenza: str = ""
    rendita: float | None = None
    rendita_grezza: str = ""
    indirizzo: str = ""
    partita: str = ""


@dataclass
class Intestato:
    """Chi risulta titolare di un diritto. Dato personale: vedi `AVVISO_INTESTATI`."""

    nominativo: str
    codice_fiscale: str = ""
    titolarita: str = ""


@dataclass
class Esito:
    """Lo stato di una richiesta e, se conclusa, ciò che ha restituito."""

    richiesta: str
    stato: str
    immobili: list[Immobile] = field(default_factory=list)
    intestati: list[Intestato] = field(default_factory=list)
    errore: str = ""

    @property
    def concluso(self) -> bool:
        return self.stato in ("completed", "error")

    @property
    def nessuna_corrispondenza(self) -> bool:
        return NESSUNA_CORRISPONDENZA in self.errore.upper()


@dataclass
class Riferimento:
    """Le coordinate catastali con cui si interroga."""

    provincia: str
    comune: str
    foglio: str
    particella: str
    sezione: str = ""
    subalterno: str = ""
    codice_belfiore: str = ""

    def corpo(self, tipo: str = "") -> dict:
        for nome in ("provincia", "comune", "foglio", "particella"):
            if not str(getattr(self, nome)).strip():
                raise VisuraErrore(f"manca {nome}: servono provincia, Comune, foglio e particella")
        if re.sub(r"[^a-z]", "", self.provincia.casefold()) in (
                "trento", "tn", "bolzano", "bz", "bozen", "bolzanobozen"):
            raise VisuraErrore(
                "a Trento e Bolzano il catasto è gestito dalle Province autonome e SISTER non lo "
                "copre: la visura si chiede al servizio provinciale"
            )
        campi = {"provincia": self.provincia, "comune": self.comune, "foglio": self.foglio,
                 "particella": self.particella, "sezione": self.sezione, "subalterno": self.subalterno,
                 "codice_belfiore": self.codice_belfiore, "tipo_catasto": tipo}
        return {k: str(v).strip() for k, v in campi.items() if str(v).strip()}


def _righe_con(dato, chiavi: set[str]) -> list[dict]:
    """Tutte le righe che hanno certe colonne, a qualunque profondità, senza doppioni.

    Il servizio riporta le stesse righe in più punti della risposta. Si riconoscono
    dalle colonne invece che dal percorso, che la documentazione non fissa del tutto.
    """
    trovate: list[dict] = []

    def visita(d) -> None:
        if isinstance(d, dict):
            riga = {testo(k).casefold(): v for k, v in d.items()}
            if chiavi <= riga.keys() and riga not in trovate:
                trovate.append(riga)
            for v in d.values():
                visita(v)
        elif isinstance(d, list):
            for v in d:
                visita(v)

    visita(dato)
    return trovate


def _leggi_esito(identificativo: str, corpo: dict) -> Esito:
    dati = corpo.get("data") if isinstance(corpo.get("data"), dict) else {}
    immobili = [
        Immobile(
            foglio=testo(r.get("foglio")), particella=testo(r.get("particella")),
            subalterno=testo(r.get("sub")), categoria=testo(r.get("categoria")),
            classe=testo(r.get("classe")), consistenza=testo(r.get("consistenza")),
            rendita=rendita(r.get("rendita")), rendita_grezza=testo(r.get("rendita")),
            indirizzo=testo(r.get("indirizzo")), partita=testo(r.get("partita")),
        )
        for r in (_righe_con(dati.get("immobili"), {"foglio", "particella"})
                  or _righe_con(dati.get("results"), {"foglio", "particella"}))
    ]
    intestati = [
        Intestato(testo(r.get("nominativo o denominazione")), testo(r.get("codice fiscale")),
                  testo(r.get("titolarità")))
        for r in _righe_con(dati, {"nominativo o denominazione"})
    ]
    return Esito(identificativo, testo(corpo.get("status")).lower(), immobili, intestati,
                 testo(dati.get("error") or corpo.get("error"))[:300])


# ---------------------------------------------------------------------------
# Cliente
# ---------------------------------------------------------------------------

class ClienteVisura:
    """Parla con il proprio `visura-api`. Nessuna richiesta viene ripetuta da sola.

    Ogni richiesta diventa un'interrogazione a SISTER con l'identità di chi lo
    esegue: ripeterla in automatico ne lancerebbe una seconda a suo nome.
    """

    def __init__(self, url: str = "", chiave: str | None = None, apri=None,
                 dormi=time.sleep, orologio=time.monotonic) -> None:
        self.url = indirizzo_valido(url or os.environ.get(VARIABILE_URL) or URL_PREDEFINITO)
        self._chiave = (os.environ.get(VARIABILE_CHIAVE, "") if chiave is None else chiave).strip()
        if not re.fullmatch(r"[!-~]*", self._chiave):
            raise VisuraErrore(f"il valore di {VARIABILE_CHIAVE} contiene spazi o caratteri non ammessi")
        self._apri = apri or apri_predefinito()
        self._dormi = dormi
        self._orologio = orologio

    def __repr__(self) -> str:
        return f"ClienteVisura({self.url})"

    def _chiama(self, percorso: str, corpo: dict | None = None) -> dict:
        richiesta = urllib.request.Request(
            f"{self.url}{percorso}",
            data=None if corpo is None else json.dumps(corpo).encode("utf-8"),
            headers={"Accept": "application/json", "Content-Type": "application/json"},
            method="GET" if corpo is None else "POST",
        )
        if self._chiave:
            richiesta.add_unredirected_header("X-API-Key", self._chiave)
        try:
            with self._apri(richiesta, timeout=TIMEOUT_SECONDI) as risposta:
                dati = json.loads(risposta.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            errore = self._errore_http(e)
            e.close()
            raise errore from None
        except ValueError:
            raise VisuraErrore(f"{self.url} ha risposto con un contenuto che non è JSON: è davvero visura-api?") from None
        except (OSError, http.client.HTTPException) as e:
            motivo = getattr(e, "reason", None) or e.__class__.__name__
            raise VisuraErrore(
                f"{self.url} non risponde ({testo(motivo)}). visura-api va installato e avviato a "
                "parte: la procedura è in docs/catasto-e-visure.md"
            ) from None
        if not isinstance(dati, dict):
            raise VisuraErrore(f"{self.url} ha risposto in una forma inattesa: è davvero visura-api?")
        return dati

    def _errore_http(self, e: urllib.error.HTTPError) -> VisuraErrore:
        if 300 <= e.code < 400:
            return VisuraErrore("il servizio ha risposto con un reindirizzamento, che non si segue", e.code)
        fissi = {
            401: f"il servizio chiede la sua chiave: va messa in {VARIABILE_CHIAVE}, uguale ad API_KEY del server",
            403: f"chiave rifiutata: {VARIABILE_CHIAVE} deve essere uguale ad API_KEY del server",
            404: "richiesta non trovata: i risultati restano in memoria circa un'ora e si perdono al riavvio",
            429: "la coda del servizio è piena: aspettare che le richieste in corso finiscano",
        }
        if e.code in fissi:
            return VisuraErrore(fissi[e.code], e.code)
        try:
            corpo = json.loads(e.read().decode("utf-8", errors="replace"))
        except (ValueError, OSError, http.client.HTTPException):
            corpo = {}
        dettaglio = corpo.get("detail") if isinstance(corpo, dict) else None
        if isinstance(dettaglio, list):
            # Solo il campo e il motivo: la voce completa ripete il valore inviato.
            dettaglio = "; ".join(
                f"{testo((d.get('loc') or ['campo'])[-1])}: {testo(d.get('msg'))}"
                for d in dettaglio if isinstance(d, dict)
            )
        messaggio = testo(dettaglio)
        if self._chiave:
            messaggio = messaggio.replace(self._chiave, "[chiave omessa]")
        return VisuraErrore(f"il servizio ha risposto {e.code}" + (f": {messaggio[:300]}" if messaggio else ""), e.code)

    def stato(self) -> dict:
        """Raggiungibilità, sessione SISTER e richieste in coda."""
        return self._chiama("/health")

    def chiedi_immobile(self, riferimento: Riferimento, tipo: str = "F") -> list[str]:
        """Accoda la visura e restituisce gli identificativi.

        Con `tipo` vuoto il servizio interroga entrambi i catasti, quindi due volte.
        """
        if tipo not in ("", "F", "T"):
            raise VisuraErrore("il tipo di catasto è F per i fabbricati oppure T per i terreni")
        dati = self._chiama("/visura", riferimento.corpo(tipo))
        identificativi = dati.get("request_ids")
        esito = [testo(i) for i in identificativi if testo(i)] if isinstance(identificativi, list) else []
        if not esito:
            raise VisuraErrore("il servizio ha accettato la richiesta senza restituirne l'identificativo")
        return esito

    def chiedi_intestati(self, riferimento: Riferimento, tipo: str = "F") -> str:
        """Accoda la richiesta degli intestatari e ne restituisce l'identificativo."""
        if tipo not in ("F", "T"):
            raise VisuraErrore("per gli intestati il tipo di catasto è obbligatorio: F oppure T")
        if tipo == "F" and not riferimento.subalterno:
            raise VisuraErrore("per un fabbricato serve il subalterno: si legge con `visura immobile`")
        if tipo == "T" and riferimento.subalterno:
            raise VisuraErrore("i terreni non hanno subalterno: va tolto")
        identificativo = testo(self._chiama("/visura/intestati", riferimento.corpo(tipo)).get("request_id"))
        if not identificativo:
            raise VisuraErrore("il servizio ha accettato la richiesta senza restituirne l'identificativo")
        return identificativo

    def esito(self, identificativo: str) -> Esito:
        """Lo stato attuale di una richiesta."""
        identificativo = str(identificativo).strip()
        if not identificativo:
            raise VisuraErrore("serve l'identificativo della richiesta")
        return _leggi_esito(
            identificativo, self._chiama(f"/visura/{urllib.parse.quote(identificativo, safe='')}"))

    def attendi(self, identificativi: list[str], secondi: float = ATTESA_PREDEFINITA,
                intervallo: float = INTERVALLO_PREDEFINITO) -> list[Esito]:
        """Aspetta che tutte le richieste siano concluse, entro un tempo dichiarato."""
        fine = self._orologio() + secondi
        conclusi: dict[str, Esito] = {}
        while True:
            for i in identificativi:
                if i not in conclusi:
                    esito = self.esito(i)
                    if esito.concluso:
                        conclusi[i] = esito
            sospesi = [i for i in identificativi if i not in conclusi]
            if not sospesi:
                return [conclusi[i] for i in identificativi]
            resta = fine - self._orologio()
            # Nella forma negata anche un'attesa non numerica finisce, invece di durare sempre.
            if not resta > 0:
                raise TempoScaduto(
                    f"ancora in lavorazione dopo {secondi:.0f} secondi. Può mancare la conferma "
                    "dell'accesso sul telefono, oppure SISTER è lento", sospesi)
            self._dormi(min(intervallo, resta))
