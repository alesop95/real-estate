# -*- coding: utf-8 -*-
"""Test dei due servizi catastali, senza rete.

Le risposte sono finte e costruite sulla forma documentata dai due fornitori: provano
che il codice legge quella forma e ne tollera le lacune, non che i servizi rispondano
davvero così. La prima chiamata reale resta da fare.

Tre gruppi contano più degli altri, perché il loro fallimento non si vedrebbe: la
chiave che non deve comparire in nessun messaggio né seguire un reindirizzamento, la
rendita che non deve diventare un numero plausibile e falso, e gli intestati che non
devono finire fuori da `_notes/`.
"""

from __future__ import annotations

import importlib.util
import io
import json
import socket
import sys
import threading
import urllib.error
import urllib.parse
from email.message import Message
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import pytest

RADICE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RADICE / "src"))

from immobiliare import annunci as A  # noqa: E402
from immobiliare import visura as V  # noqa: E402
from immobiliare import zornade as Z  # noqa: E402

_spec = importlib.util.spec_from_file_location("valuta_catasto", RADICE / "tools" / "valuta.py")
valuta = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(valuta)

CHIAVE = "zrn_" + "k7Q" * 21 + "z"


class Apri:
    """Apertura finta: consuma le risposte in ordine e conserva le richieste."""

    def __init__(self, *risposte) -> None:
        self.risposte = list(risposte)
        self.richieste = []

    def __call__(self, richiesta, timeout=None):
        self.richieste.append(richiesta)
        assert self.risposte, f"richiesta non prevista: {richiesta.full_url}"
        r = self.risposte.pop(0)
        if isinstance(r, Exception):
            raise r
        return io.BytesIO(r if isinstance(r, bytes) else json.dumps(r).encode("utf-8"))

    def parametri(self, indice: int = -1) -> dict:
        return dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(self.richieste[indice].full_url).query))


def errore(stato: int, corpo=None, **intestazioni) -> urllib.error.HTTPError:
    testate = Message()
    for nome, valore in intestazioni.items():
        testate[nome.replace("_", "-")] = str(valore)
    grezzo = corpo if isinstance(corpo, bytes) else json.dumps(corpo or {}).encode("utf-8")
    return urllib.error.HTTPError("https://esempio.invalid", stato, "x", testate, io.BytesIO(grezzo))


@pytest.fixture(autouse=True)
def ambiente(monkeypatch, tmp_path):
    """Nessuna variabile della macchina, nessuna rete, nessun file vero del progetto."""
    for nome in (Z.VARIABILE_CHIAVE, V.VARIABILE_URL, V.VARIABILE_CHIAVE):
        monkeypatch.delenv(nome, raising=False)

    vera = socket.socket.connect

    def solo_locale(self, indirizzo):
        assert indirizzo[0] in ("127.0.0.1", "::1"), f"rete non ammessa nei test: {indirizzo}"
        return vera(self, indirizzo)

    monkeypatch.setattr(socket.socket, "connect", solo_locale)
    monkeypatch.setattr(valuta, "RADICE", tmp_path)
    monkeypatch.setattr(valuta, "ARCHIVIO", tmp_path / "data" / "annunci.csv")


def particella(fid="IT.1", **altro) -> dict:
    return {"fid": fid, "label": "345", "foglio": "12", "sezione": None, "area_m2": 812.4,
            "municipality": {"code": "X000", "name": "Esempio", "province": "XX", "region": "Y"},
            "municipality_name": "Esempio", "centroid": {"lat": 43.1, "lng": 13.5},
            "cadastral_reference": "X000_0012.345", **altro}


SCHEDA = {
    **particella(),
    "risk": {"seismic_zone": 2, "pga": 0.18, "flood_level": "HPH", "landslide_level": None},
    "subsidence": {"velocity_mm_year": -1.4, "risk_class": 1, "risk_label": "stabile", "trend": "costante"},
    "valuation": {"zone": "B1", "zone_description": "Centro", "fascia": "B", "property_type": "Abitazioni civili",
                  "condition": "NORMALE", "purchase": {"min_eur_m2": 1000, "max_eur_m2": 1400},
                  "rental": {"min_eur_m2": 4.1, "max_eur_m2": 5.5}},
    "valuation_history": {"semesters": [
        {"semester": "2025-1", "zone": "B1", "purchase": {"min": 1000, "max": 1400, "mid": 1200}, "gross_yield_pct": 4.8},
        {"semester": "2020-1", "zone": "B1", "purchase": {"min": 1100, "max": 1500}},
        {"semester": "2016-1", "zone": "C9", "purchase": {"mid": 300}},
    ]},
    "coastal_erosion": None, "cultural_heritage": [],
}


def cliente(*risposte, attese=None) -> tuple[Z.ClienteZornade, Apri]:
    apri = Apri(*risposte)
    return Z.ClienteZornade(CHIAVE, apri, (attese if attese is not None else []).append), apri


# ---------------------------------------------------------------------------
# Zornade: chiave
# ---------------------------------------------------------------------------

def test_la_chiave_sta_solo_nell_intestazione():
    c, apri = cliente({"data": [particella()]})
    c.cerca("Esempio", "12", "345")
    richiesta = apri.richieste[0]
    assert richiesta.full_url.startswith("https://api.zornade.com/api/v2/parcels/search?")
    assert CHIAVE not in richiesta.full_url
    # Fuori da `headers` significa fra quelle che urllib non riporta su un rinvio.
    assert richiesta.unredirected_hdrs == {"X-api-key": CHIAVE}
    assert CHIAVE not in str(richiesta.headers)
    assert CHIAVE not in repr(c) and apri.parametri() == {
        "comune": "Esempio", "foglio": "12", "label": "345", "limit": "100"}


@pytest.mark.parametrize("valore", ["", "   ", "zrn_corta", CHIAVE[4:], CHIAVE + "x", CHIAVE[:30] + "\n" + CHIAVE[31:]])
def test_chiave_assente_o_malformata_non_chiama_e_non_si_cita(valore):
    apri = Apri()
    with pytest.raises(Z.ChiaveAssente) as e:
        Z.ClienteZornade(valore, apri).cerca("Esempio")
    assert not apri.richieste
    assert Z.VARIABILE_CHIAVE in str(e.value)
    assert not valore.strip() or valore.strip() not in str(e.value)


def test_la_chiave_ripetuta_dal_servizio_si_omette_anche_a_cavallo_del_taglio():
    # La chiave comincia al carattere 280, quindi un taglio a 300 la spezzerebbe.
    corpo = {"error": "INVALID_API_KEY", "message": "a" * 280 + CHIAVE, "hint": f"key {CHIAVE}"}
    c, _ = cliente(errore(401, corpo))
    with pytest.raises(Z.ZornadeErrore) as e:
        c.cerca("Esempio")
    assert "zrn_" not in str(e.value) and "chiave rifiutata" in str(e.value)
    # Neanche nella catena delle eccezioni, che un traceback stamperebbe.
    assert e.value.__suppress_context__


class _Rinvia(BaseHTTPRequestHandler):
    visti: list = []

    def do_GET(self):
        self.visti.append((self.path, self.headers.get("x-api-key")))
        self.send_response(302)
        self.send_header("Location", "/altrove")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def log_message(self, *_):
        pass


@pytest.fixture
def server_che_rinvia():
    _Rinvia.visti = []
    server = HTTPServer(("127.0.0.1", 0), _Rinvia)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{server.server_port}"
    server.shutdown()
    server.server_close()


def test_i_reindirizzamenti_non_si_seguono(server_che_rinvia, monkeypatch):
    """Con l'apertura vera e un server vero, perché è un comportamento di urllib."""
    monkeypatch.setenv("no_proxy", "127.0.0.1")
    monkeypatch.setattr(Z, "BASE", server_che_rinvia)
    with pytest.raises(Z.ZornadeErrore, match="reindirizzamento"):
        Z.ClienteZornade(CHIAVE).cerca("Esempio")
    with pytest.raises(V.VisuraErrore, match="reindirizzamento"):
        V.ClienteVisura(server_che_rinvia, "segreta").stato()
    assert [p.split("?")[0] for p, _ in _Rinvia.visti] == ["/parcels/search", "/health"]


# ---------------------------------------------------------------------------
# Zornade: errori e nuovi tentativi
# ---------------------------------------------------------------------------

@pytest.mark.parametrize("stato, codice, atteso", [
    (400, "INVALID_PARAMS", "parametri"), (400, "OUT_OF_BOUNDS", "territorio"),
    (401, "API_KEY_REQUIRED", "chiede una chiave"), (403, "INSUFFICIENT_SCOPE", "non è abilitata"),
    (404, "NOT_FOUND", "nessun dato"), (429, "TOO_MANY_ATTEMPTS", "non insistere"),
    (502, "QUERY_ERROR", "errore interno"),
])
def test_errori_definitivi_senza_nuovi_tentativi(stato, codice, atteso):
    c, apri = cliente(errore(stato, {"error": codice, "message": "dettaglio", "hint": "suggerimento"}))
    with pytest.raises(Z.ZornadeErrore, match=atteso) as e:
        c.cerca("Esempio")
    assert (e.value.codice, e.value.stato, len(apri.richieste)) == (codice, stato, 1)
    assert "dettaglio" in str(e.value) and "suggerimento" in str(e.value)


def test_errore_senza_json_e_risposta_non_json():
    c, _ = cliente(errore(500, b"<html>"))
    with pytest.raises(Z.ZornadeErrore, match="risposto 500"):
        c.cerca("Esempio")
    c, _ = cliente(b"<html>")
    with pytest.raises(Z.ZornadeErrore, match="non è JSON"):
        c.cerca("Esempio")


def test_nuovi_tentativi_con_l_attesa_chiesta_dal_servizio():
    attese = []
    c, apri = cliente(
        errore(429, {"error": "RATE_LIMITED", "retry_after_seconds": 9}, Retry_After=7),
        errore(503, {"error": "QUERY_TIMEOUT", "retry_after_seconds": 3}),
        {"data": [particella()]}, attese=attese)
    assert len(c.cerca("Esempio").particelle) == 1
    assert attese == [7, 3] and len(apri.richieste) == 3


def test_i_tentativi_finiscono_e_la_data_in_retry_after_non_rompe():
    attese = []
    c, apri = cliente(*[errore(503, b"", Retry_After="Fri, 25 Dec 2026 10:00:00 GMT") for _ in range(3)], attese=attese)
    with pytest.raises(Z.ZornadeErrore, match="non disponibile"):
        c.cerca("Esempio")
    assert attese == [2, 4] and len(apri.richieste) == Z.TENTATIVI


def test_attesa_troppo_lunga_non_blocca_il_terminale():
    attese = []
    c, _ = cliente(errore(429, {"error": "RATE_LIMITED"}, Retry_After=1800), attese=attese)
    with pytest.raises(Z.ZornadeErrore, match="1800 secondi"):
        c.cerca("Esempio")
    assert attese == []


def test_rete_assente():
    for guasto in (urllib.error.URLError("nome non risolto"), TimeoutError(), ConnectionResetError()):
        c, _ = cliente(guasto)
        with pytest.raises(Z.ZornadeErrore, match="non raggiungibile"):
            c.cerca("Esempio")


# ---------------------------------------------------------------------------
# Zornade: lettura
# ---------------------------------------------------------------------------

def test_paginazione_segue_il_cursore():
    c, apri = cliente(
        {"data": [particella("1"), particella("2")], "meta": {"total": 3, "next_cursor": "c2", "licenses": ["OMI"]}},
        {"data": [particella("3")], "meta": {"total": 3, "next_cursor": None}})
    e = c.cerca("Esempio")
    assert [p.fid for p in e.particelle] == ["1", "2", "3"]
    assert e.completo and e.totale == 3 and e.licenze == ["OMI"]
    assert "cursor" not in apri.parametri(0) and apri.parametri(1)["cursor"] == "c2"


def test_paginazione_si_ferma_al_tetto_e_lo_dice():
    c, apri = cliente(
        {"data": [particella(str(i)) for i in range(100)], "meta": {"total": 900, "next_cursor": "a"}},
        {"data": [particella(str(i)) for i in range(100, 120)], "meta": {"total": 900, "next_cursor": "b"}})
    e = c.cerca("Esempio", massimo=120)
    assert len(e.particelle) == 120 and not e.completo
    assert apri.parametri(1)["limit"] == "20"


def test_paginazione_non_gira_a_vuoto():
    ripetuto = {"data": [particella()], "meta": {"next_cursor": "x"}}
    c, apri = cliente(ripetuto, ripetuto)
    assert not c.cerca("Esempio").completo and len(apri.richieste) == 2
    c, apri = cliente({"data": [], "meta": {"next_cursor": "x"}})
    assert c.cerca("Esempio").particelle == [] and len(apri.richieste) == 1


def test_paginazione_ha_un_tetto_di_pagine_e_non_ripete_le_particelle():
    # Pagine minuscole con un cursore sempre nuovo: senza tetto sarebbero 300 richieste.
    c, apri = cliente(*[{"data": [particella(str(i))], "meta": {"next_cursor": f"c{i}"}} for i in range(300)])
    assert not c.cerca("Esempio").completo and len(apri.richieste) == Z.MASSIMO_PAGINE
    # Un cursore nuovo che riporta sempre le stesse righe.
    c, apri = cliente(*[{"data": [particella("1")], "meta": {"next_cursor": f"c{i}"}} for i in range(9)])
    e = c.cerca("Esempio")
    assert [p.fid for p in e.particelle] == ["1"] and not e.completo and len(apri.richieste) == 2


def test_risposta_senza_risultati_non_diventa_un_risultato():
    c, _ = cliente({"data": {"results": []}}, {"data": {**particella("5"), "links": [{"a": 1}]}})
    assert c.cerca_via("Via Roma") == []
    assert c.in_punto(43.1, 13.5).particelle[0].fid == "5"


def test_punto():
    c, apri = cliente({"data": particella()}, {"data": {"parcels": [particella("7")]}})
    assert c.in_punto(43.1, 13.5).particelle[0].comune == "Esempio"
    assert apri.parametri() == {"lat": "43.1", "lng": "13.5"}
    assert c.in_punto(43.1, 13.5).particelle[0].fid == "7"
    with pytest.raises(Z.ZornadeErrore, match="scambiate"):
        c.in_punto(13.5, 43.1)
    with pytest.raises(Z.ZornadeErrore, match="fuori dall'Italia"):
        c.in_punto(float("nan"), 13.5)
    assert len(apri.richieste) == 2


def test_scheda_completa():
    c, apri = cliente({"data": SCHEDA, "meta": {"licenses": [{"name": "OMI", "url": "https://x"}, "ISPRA"]}})
    s = c.scheda("a/b c")
    assert "/parcels/a%2Fb%20c?" in apri.richieste[0].full_url
    chiesti = apri.parametri()["include"].split(",")
    # Senza `basic` il servizio non è tenuto a dire il Comune.
    assert {"basic", "risk"} <= set(chiesti) and not {"omi", "omi_history", "all"} & set(chiesti)
    assert (s.particella.etichetta, s.particella.area_mq) == ("345", 812.4)
    assert s.valutazioni[0].acquisto_medio == 1200 and s.valutazioni[0].affitto_max == 5.5
    assert [x.semestre for x in s.storico] == ["2016-1", "2020-1", "2025-1"]
    assert s.licenze == ["OMI, https://x", "ISPRA"]
    # La forma mostrata nella documentazione del fornitore: una voce per blocco.
    assert Z._licenze({"licenses": {"risk": {"name": "CC BY 4.0", "url": "https://x", "attribution": "INGV / ISPRA"}}}) == [
        "risk, CC BY 4.0, https://x, INGV / ISPRA"]


def test_andamento_confronta_solo_la_stessa_zona():
    a = Z.andamento(Z.Scheda(Z.Particella("1"), SCHEDA).storico)
    # Partendo dal 2016, che è in un'altra zona, risulterebbe un +300 per cento.
    assert (a.da, a.a, a.zona, a.cambio_zona) == ("2020-1", "2025-1", "B1", True)
    assert a.variazione == pytest.approx(1200 / 1300 - 1)
    assert Z.andamento([]) is None


def test_semestri_in_forme_diverse_si_ordinano_nel_tempo():
    assert sorted(["2/2020", "20211", "2019-S2", "1/2020"], key=Z._ordine) == ["2019-S2", "1/2020", "2/2020", "20211"]


def test_segnalazioni():
    s = Z.segnalazioni(Z.Scheda(Z.Particella("1"), SCHEDA))
    assert [x.peso for x in s] == ["grave", "attenzione", "attenzione"]
    assert "idraulica elevata" in s[0].fatto and "sismica 2" in s[1].fatto and "scese" in s[2].fatto

    def di(**rischio):
        return [(x.peso, x.fatto) for x in Z.segnalazioni(Z.Scheda(Z.Particella("1"), {"risk": rischio}))]
    assert di(seismic_zone="3", flood_level=None, landslide_level=None) == []
    assert di(landslide_level="P4")[0][0] == "grave" and di(landslide_level="AA")[0][0] == "attenzione"
    # Un livello nuovo non deve sparire, che si leggerebbe come assenza di rischio.
    assert "ZZZ" in di(flood_level="ZZZ")[0][1]
    assert "sismica 2" in di(seismic_zone="Zona 2")[0][1] and "sismica 2" in di(seismic_zone="2B")[0][1]
    assert di(seismic_zone=3.0) == [] and "non riconosciuta (X)" in di(seismic_zone="X")[0][1]


@pytest.mark.parametrize("vuoto", [None, {}, [], [None], "testo", 3])
def test_blocchi_vuoti_o_di_forma_inattesa(vuoto):
    s = Z.Scheda(Z.Particella("1"), dict.fromkeys(Z.BLOCCHI_SCHEDA, vuoto))
    assert (s.rischio, s.subsidenza, s.valutazioni, s.storico, Z.segnalazioni(s)) == ({}, {}, [], [], [])


def test_blocchi_a_lista():
    s = Z.Scheda(Z.Particella("1"), {"risk": [{"flood_level": "LPH"}], "valuation": [SCHEDA["valuation"]] * 2,
                                     "valuation_history": SCHEDA["valuation_history"]["semesters"]})
    assert s.rischio["flood_level"] == "LPH" and len(s.valutazioni) == 2 and len(s.storico) == 3


def test_rischio_a_lista_conta_ogni_voce():
    for lista in ([{"flood_level": "LPH"}, {"flood_level": "HPH"}], [{"flood_level": None}, {"flood_level": "HPH"}]):
        s = Z.Scheda(Z.Particella("1"), {"risk": lista})
        assert Z.segnalazioni(s)[0].peso == "grave" and "HPH" in s.livelli("flood_level")


def test_blocco_annidato_non_si_dichiara_vuoto(capsys):
    valuta._stampa_grezzo("Beni culturali", {"sites": [{"name": "Villa"}], "count": None})
    assert "sites.name: Villa" in capsys.readouterr().out
    valuta._stampa_grezzo("Beni culturali", [{"name": f"B{i}"} for i in range(7)])
    assert "altre 2 voci non mostrate" in capsys.readouterr().out
    valuta._stampa_grezzo("Beni culturali", {"a": list(range(50))})
    assert "altri 10 valori" in capsys.readouterr().out
    valuta._stampa_grezzo("Beni culturali", {"a": None})
    assert "nessun dato" in capsys.readouterr().out


def test_testo_esterno_senza_sequenze_di_controllo():
    assert Z.testo("a\x1b[31mb\nc") == "a [31mb c"


# ---------------------------------------------------------------------------
# Visura: rendita e categoria
# ---------------------------------------------------------------------------

@pytest.mark.parametrize("scritto, atteso", [
    ("361,52", 361.52), ("1.234,56", 1234.56), ("1.234", 1234.0), ("450", 450.0), ("612.45", 612.45),
    ("Euro 1.234,56", 1234.56), ("R.Euro:361,52", 361.52), ("€ 450,5", 450.5), ("450,00 €", 450.0),
    ("Euro 361,52 Lire 700.000", 361.52), ("Lire 700.000 Euro 361,52", 361.52), ("361,52 euro 700.000 lire", 361.52),
    ("Lit. 700.000 Euro 361,52", 361.52), ("L700.000 Euro 361,52", 361.52), ("Rendita: 361,52", 361.52),
    ("12.345.678,90", 12345678.9), ("1,234.56", 1234.56), ("1'234,56", 1234.56), (387.34, 387.34), (0, 0.0), ("0,00", 0.0),
])
def test_rendita_leggibile(scritto, atteso):
    assert V.rendita(scritto) == pytest.approx(atteso)


@pytest.mark.parametrize("scritto", [
    None, "", "-", "n.d.", True, "Lire 700.000", "L. 700.000", "700.000 lire", "-450,00", "1,234", "1.23.456",
    "1.234,567", "1,2,3", "12.34,56", "450 e 380", "Euro 1 234,56", "1 234,56 Euro", "Euro 1\xa0234,56",
    "Lit. 700.000", "Lit.700.000", "L 700.000", "L700.000", "ITL 700.000", "₤ 700.000", "R.D. 12,34", 10**400, float("nan"), float("inf"), -3,
])
def test_rendita_ambigua_o_assente_resta_ignota(scritto):
    assert V.rendita(scritto) is None


def test_categoria():
    assert [V.categoria(c) for c in ("A/3", "A03", "a3", "C/6", "F/5", "A/10", "SEMINATIVO", None)] == [
        "A/3", "A/3", "A/3", "C/6", "F/5", "A/10", "", ""]


# ---------------------------------------------------------------------------
# Visura: cliente
# ---------------------------------------------------------------------------

RIF = V.Riferimento("Esempio", "Esempio", "12", "345")
UNITA = {"Foglio": "12", "Particella": "345", "Sub": "4", "Categoria": "A/3", "Classe": "2",
         "Consistenza": "5 vani", "Rendita": "Euro 1.234,56", "Indirizzo": "VIA ESEMPIO", "Partita": "1"}
BOX = {**UNITA, "Sub": "9", "Categoria": "C/6", "Rendita": "60,00"}
PERSONA = {"Nominativo o denominazione": "PERSONA DI PROVA", "Codice fiscale": "XXXXXX00X00X000X",
           "Titolarità": "Proprietà per 1/1"}


def fatto(*unita, **dati) -> dict:
    return {"status": "completed", "data": {"immobili": list(unita), "results": [{"immobile": u} for u in unita], **dati}}


def servizio(*risposte, chiave="") -> tuple[V.ClienteVisura, Apri]:
    apri = Apri(*risposte)
    return V.ClienteVisura(chiave=chiave, apri=apri, dormi=lambda _: None), apri


@pytest.mark.parametrize("url", [
    "http://192.0.2.10:8000", "http://esempio.invalid", "http://localhost.esempio.invalid", "http://127.0.0.1.esempio.invalid",
    "ftp://localhost", "localhost:8000", "", "http://", "http://utente:parola@localhost:8000", "http://localhost:8000?k=1",
    "http://localhost:porta",
])
def test_indirizzi_rifiutati(url):
    with pytest.raises(V.VisuraErrore) as e:
        V.indirizzo_valido(url)
    assert "parola" not in str(e.value)


@pytest.mark.parametrize("url", ["http://localhost:8000/", "http://127.0.0.1:9", "http://[::1]:8000", "https://esempio.invalid"])
def test_indirizzi_ammessi(url):
    assert V.indirizzo_valido(url) == url.rstrip("/")


def test_indirizzo_e_chiave_dalle_variabili(monkeypatch):
    assert V.ClienteVisura(apri=Apri()).url == V.URL_PREDEFINITO
    monkeypatch.setenv(V.VARIABILE_URL, "http://127.0.0.1:9000")
    monkeypatch.setenv(V.VARIABILE_CHIAVE, "segreta")
    apri = Apri({"status": "ok"})
    c = V.ClienteVisura(apri=apri)
    c.stato()
    assert apri.richieste[0].full_url == "http://127.0.0.1:9000/health"
    assert apri.richieste[0].unredirected_hdrs == {"X-api-key": "segreta"}
    assert "segreta" not in repr(c)


def test_accodamento():
    c, apri = servizio({"request_ids": ["a"], "status": "queued"}, {"request_ids": ["a", "b"]}, {"request_id": "p"})
    assert c.chiedi_immobile(RIF) == ["a"]
    assert json.loads(apri.richieste[0].data) == {
        "provincia": "Esempio", "comune": "Esempio", "foglio": "12", "particella": "345", "tipo_catasto": "F"}
    assert c.chiedi_immobile(RIF, "") == ["a", "b"]
    assert "tipo_catasto" not in json.loads(apri.richieste[1].data)
    con_sub = V.Riferimento("Esempio", "Esempio", "12", "345", subalterno="4")
    assert c.chiedi_intestati(con_sub, "F") == "p"
    assert apri.richieste[2].full_url.endswith("/visura/intestati") and apri.richieste[2].get_method() == "POST"


def test_richieste_sbagliate_non_partono():
    c, apri = servizio()
    con_sub = V.Riferimento("Esempio", "Esempio", "12", "345", subalterno="4")
    for chiamata in (lambda: c.chiedi_intestati(RIF, "F"), lambda: c.chiedi_intestati(con_sub, "T"),
                     lambda: c.chiedi_intestati(con_sub, ""), lambda: c.chiedi_immobile(RIF, "X"),
                     lambda: c.chiedi_immobile(V.Riferimento("Esempio", "", "12", "345")),
                     lambda: c.chiedi_immobile(V.Riferimento("Bolzano/Bozen", "X", "1", "2")), lambda: c.esito(" ")):
        with pytest.raises(V.VisuraErrore):
            chiamata()
    assert not apri.richieste


@pytest.mark.parametrize("stato, atteso", [(401, "API_KEY"), (403, "API_KEY"), (404, "un'ora"), (429, "coda")])
def test_errori_del_servizio_senza_ripetizioni(stato, atteso):
    c, apri = servizio(errore(stato, {"detail": "x"}))
    with pytest.raises(V.VisuraErrore, match=atteso):
        c.chiedi_immobile(RIF)
    assert len(apri.richieste) == 1


def test_errore_di_validazione_non_ripete_i_valori_inviati():
    c, _ = servizio(errore(422, {"detail": [{"loc": ["body", "foglio"], "msg": "non valido", "input": "VALORE"}]}),
                    errore(500, {"detail": "guasto con segreta"}), chiave="segreta")
    with pytest.raises(V.VisuraErrore, match="foglio: non valido") as e:
        c.chiedi_immobile(RIF)
    assert "VALORE" not in str(e.value)
    with pytest.raises(V.VisuraErrore) as e:
        c.stato()
    assert "segreta" not in str(e.value)


def test_servizio_spento():
    c, _ = servizio(urllib.error.URLError(ConnectionRefusedError("rifiutata")))
    with pytest.raises(V.VisuraErrore, match="installato e avviato"):
        c.stato()


def test_esito_letto_una_volta_sola_anche_se_ripetuto_nella_risposta():
    c, _ = servizio(fatto(UNITA, BOX))
    e = c.esito("a")
    assert [(i.subalterno, i.categoria, i.rendita) for i in e.immobili] == [("4", "A/3", 1234.56), ("9", "C/6", 60.0)]
    c, _ = servizio({"status": "completed", "data": {"results": [{"immobile": UNITA, "intestati": [PERSONA]}]}})
    e = c.esito("a")
    assert len(e.immobili) == 1 and e.intestati[0].titolarita == "Proprietà per 1/1"
    c, _ = servizio({"status": "completed", "data": {"intestati": [PERSONA], "results": [{"intestati": [PERSONA]}]}})
    assert len(c.esito("a").intestati) == 1


def test_esiti_senza_dati():
    c, _ = servizio({"status": "error", "data": {"error": V.NESSUNA_CORRISPONDENZA}},
                    {"status": "completed", "data": {"error": V.NESSUNA_CORRISPONDENZA}},
                    {"status": "error", "data": None}, {"status": "processing"})
    assert c.esito("1").nessuna_corrispondenza and c.esito("2").nessuna_corrispondenza
    assert c.esito("3").concluso and not c.esito("4").concluso


class Tempo:
    def __init__(self) -> None:
        self.ora, self.attese = 0.0, []

    def dormi(self, s: float) -> None:
        self.attese.append(s)
        self.ora += s


def test_attesa_interroga_solo_le_richieste_aperte():
    t = Tempo()
    apri = Apri({"status": "processing"}, fatto(UNITA), fatto(BOX))
    esiti = V.ClienteVisura(apri=apri, dormi=t.dormi, orologio=lambda: t.ora).attendi(["a", "b"], 60, 5)
    assert [r.full_url[-1] for r in apri.richieste] == ["a", "b", "a"]
    assert [e.richiesta for e in esiti] == ["a", "b"] and t.attese == [5]


def test_attesa_scaduta_porta_gli_identificativi():
    t = Tempo()
    apri = Apri(fatto(UNITA), *[{"status": "processing"}] * 4)
    with pytest.raises(V.TempoScaduto) as e:
        V.ClienteVisura(apri=apri, dormi=t.dormi, orologio=lambda: t.ora).attendi(["a", "b"], 12, 5)
    assert e.value.in_sospeso == ["b"] and t.attese == [5, 5, 2]


def test_attesa_non_numerica_finisce():
    t = Tempo()
    apri = Apri({"status": "processing"})
    with pytest.raises(V.TempoScaduto):
        V.ClienteVisura(apri=apri, dormi=t.dormi, orologio=lambda: t.ora).attendi(["a"], float("nan"))


# ---------------------------------------------------------------------------
# Riga di comando
# ---------------------------------------------------------------------------

@pytest.fixture
def rete(monkeypatch):
    """Mette in fila le risposte per i clienti che la riga di comando costruisce da sé."""
    def prepara(*risposte, chiave=True):
        apri = Apri(*risposte)
        monkeypatch.setattr(Z, "apri_predefinito", lambda: apri)
        monkeypatch.setattr(V, "apri_predefinito", lambda: apri)
        if chiave:
            monkeypatch.setenv(Z.VARIABILE_CHIAVE, CHIAVE)
        return apri
    return prepara


def annuncio(**campi) -> A.Annuncio:
    registro = A.Registro(valuta.ARCHIVIO)
    a = registro.aggiungi(A.Annuncio(id="house_1", **{"comune": "Esempio", **campi}))
    registro.salva()
    return a


def riletto() -> A.Annuncio:
    return A.Registro(valuta.ARCHIVIO).trova("house_1")


VISURA = ["visura", "immobile", "--provincia", "Esempio", "--comune", "Esempio", "--foglio", "12", "--particella", "345"]
INTESTATI = ["visura", "intestati", *VISURA[2:], "--subalterno", "4"]


def test_cli_senza_chiave(rete, capsys):
    apri = rete({"status": "ok"}, chiave=False)
    assert valuta.principale(["catasto", "cerca", "--comune", "Esempio"]) == 1
    assert Z.VARIABILE_CHIAVE in capsys.readouterr().out and not apri.richieste
    assert valuta.principale(["catasto", "stato"]) == 1
    uscita = capsys.readouterr().out
    assert "manca la chiave" in uscita and "stato ok" in uscita
    assert not apri.richieste[0].unredirected_hdrs


def test_cli_stato_con_chiave_non_la_mostra(rete, capsys):
    apri = rete({"status": "ok"})
    assert valuta.principale(["catasto", "stato"]) == 0
    assert "zrn_" not in capsys.readouterr().out
    assert not apri.richieste[0].unredirected_hdrs


@pytest.mark.parametrize("argomenti", [
    ["catasto", "cerca"], ["catasto", "punto", "--lat", "43"], ["catasto", "scheda"], ["catasto", "confronta"],
    ["visura", "immobile", "--comune", "X"], ["visura", "intestati"], ["visura", "esito"],
    [*VISURA, "--salva"], [*INTESTATI, "--aggiorna-annuncio", "house_1"], [*INTESTATI, "--tipo", "entrambi"],
])
def test_cli_argomenti_mancanti(rete, argomenti):
    apri = rete()
    assert valuta.principale(argomenti) == 2 and not apri.richieste


def test_cli_cerca_e_scheda(rete, capsys):
    rete({"data": [particella()], "meta": {"total": 5}}, {"data": SCHEDA, "meta": {"licenses": ["ISPRA"]}})
    assert valuta.principale(["catasto", "cerca", "--comune", "Esempio"]) == 0
    uscita = capsys.readouterr().out
    assert "IT.1" in uscita and "Mostrate 1 su 5" in uscita and Z.ATTRIBUZIONE in uscita
    assert valuta.principale(["catasto", "scheda", "--fid", "IT.1"]) == 0
    uscita = capsys.readouterr().out
    for atteso in ("[grave] Pericolosità idraulica elevata (HPH)", "1.000 - 1.400 EUR/mq", "4,1 - 5,5 EUR/mq al mese",
                   "nessuna classe indicata", "ha cambiato zona", "ISPRA", "https://zornade.com"):
        assert atteso in uscita


def test_cli_rischio_non_ricevuto_non_passa_per_assente(rete, capsys):
    rete({"data": particella()})
    assert valuta.principale(["catasto", "scheda", "--fid", "IT.1"]) == 0
    assert "non è escluso, è ignoto" in capsys.readouterr().out


def test_cli_confronta(rete, capsys):
    apri = rete({"data": [{"ignoto": {"x": 1}, "name": "VIA 4 NOVEMBRE", "score": 0.9}]}, {"data": SCHEDA}, {"data": SCHEDA})
    assert valuta.principale(["catasto", "confronta", "--id", "house_1"]) == 1
    annuncio(indirizzo="Via 4 Novembre 12/B", mq=100, prezzo_richiesto=132_000, zona_omi="C1")
    assert valuta.principale(["catasto", "confronta", "--id", "house_1"]) == 0
    assert "score: 0.9" in capsys.readouterr().out
    assert apri.parametri() == {"q": "Via 4 Novembre", "city": "Esempio", "limit": "5"}
    assert valuta.principale(["catasto", "confronta", "--id", "house_1", "--fid", "IT.1"]) == 0
    uscita = capsys.readouterr().out
    assert "+10% sulla media" in uscita and "una delle due va corretta" in uscita


def test_cli_confronta_rifiuta_un_altro_comune_e_chi_non_ha_dati(rete, capsys):
    apri = rete({"data": SCHEDA})
    annuncio(comune="Altrove")
    assert valuta.principale(["catasto", "confronta", "--id", "house_1"]) == 1
    assert not apri.richieste and "non ha dati da usare" in capsys.readouterr().out
    assert valuta.principale(["catasto", "confronta", "--id", "house_1", "--fid", "IT.1"]) == 1
    assert "non ha senso" in capsys.readouterr().out


@pytest.mark.parametrize("indirizzo, via", [
    ("Via Roma, 12", "Via Roma"), ("Via Roma 12", "Via Roma"), ("Via Roma n. 12 interno 3", "Via Roma"),
    ("Via 25 Aprile", "Via 25 Aprile"), ("Via 4 Novembre 7", "Via 4 Novembre"), ("Corso Umberto I", "Corso Umberto I"),
    ("Via Roma n°5", "Via Roma"), ("Via Roma N° 5", "Via Roma"), ("Via Roma nr.5/A", "Via Roma"),
    ("Via Roma civ. 5bis", "Via Roma"), ("Via Roma-12", "Via Roma"), ("Via Roma (12)", "Via Roma"),
    ("12, Via Roma", "Via Roma"), ("12/B Via Roma", "Via Roma"), ("Via 1° Maggio 5", "Via 1° Maggio"),
    ("Viale Milton 3", "Viale Milton"), ("12", ""), ("", ""),
])
def test_il_civico_non_parte(indirizzo, via):
    assert valuta._solo_via(indirizzo) == via


def test_cli_visura_spenta(rete, capsys):
    rete(urllib.error.URLError("rifiutata"))
    assert valuta.principale(["visura", "stato"]) == 1
    assert "docs/catasto-e-visure.md" in capsys.readouterr().out


def test_cli_visura_accoda_e_dice_come_riprendere(rete, capsys):
    apri = rete({"request_ids": ["abc"]})
    assert valuta.principale(VISURA) == 0
    assert "visura esito --richiesta abc" in capsys.readouterr().out and len(apri.richieste) == 1


def test_cli_aggiorna_annuncio_mostra_prima_e_dopo(rete, capsys):
    annuncio(rendita_catastale=400.0, note="intatta")
    rete({"request_ids": ["a"]}, fatto(UNITA))
    assert valuta.principale([*VISURA, "--aggiorna-annuncio", "house_1"]) == 0
    uscita = capsys.readouterr().out
    assert "400.00 -> 1234.56" in uscita and "vuota -> A/3" in uscita
    a = riletto()
    assert (a.rendita_catastale, a.categoria, a.note) == (1234.56, "A/3", "intatta")


def test_cli_aggiorna_non_sceglie_fra_piu_unita(rete, capsys):
    annuncio()
    rete(fatto(UNITA, BOX), fatto(UNITA, BOX))
    base = ["visura", "esito", "--richiesta", "a", "--aggiorna-annuncio", "house_1"]
    assert valuta.principale(base) == 1
    assert "2 unità possibili" in capsys.readouterr().out and riletto().rendita_catastale == 0
    assert valuta.principale([*base, "--subalterno", "0004"]) == 0
    assert riletto().rendita_catastale == 1234.56


@pytest.mark.parametrize("grezza", ["Lire 700.000", "", "0,00"])
def test_cli_rendita_inutilizzabile_non_sovrascrive(rete, capsys, grezza):
    annuncio(rendita_catastale=400.0)
    rete(fatto({**UNITA, "Rendita": grezza}))
    assert valuta.principale(["visura", "esito", "--richiesta", "a", "--aggiorna-annuncio", "house_1"]) == 0
    assert "resta 400.00" in capsys.readouterr().out and riletto().rendita_catastale == 400.0


def test_cli_aggiorna_un_annuncio_inesistente_non_interroga(rete):
    apri = rete()
    assert valuta.principale([*VISURA, "--aggiorna-annuncio", "house_9"]) == 1 and not apri.richieste


def test_cli_aggiorna_rifiuta_un_altro_comune(rete, capsys):
    annuncio(comune="Altrove")
    rete({"request_ids": ["a"]}, fatto(UNITA))
    assert valuta.principale([*VISURA, "--aggiorna-annuncio", "house_1"]) == 1
    assert "a registro è a Altrove" in capsys.readouterr().out and riletto().categoria == ""


def test_cli_dice_quando_il_comune_non_e_confrontato(rete, capsys):
    annuncio()
    muta = {k: v for k, v in particella().items() if not k.startswith("municipality")}
    rete(fatto(UNITA), {"data": muta})
    assert valuta.principale(["visura", "esito", "--richiesta", "a", "--aggiorna-annuncio", "house_1"]) == 0
    assert "Comune non confrontato" in capsys.readouterr().out
    assert valuta.principale(["catasto", "confronta", "--id", "house_1", "--fid", "IT.1"]) == 0
    assert "non è stato controllato" in capsys.readouterr().out


def test_cli_registro_bloccato_da_un_altro_programma(rete, capsys, monkeypatch):
    annuncio()
    rete(fatto(UNITA))

    def bloccato(_):
        raise PermissionError(13, "Permission denied")
    monkeypatch.setattr(A.Registro, "salva", bloccato)
    assert valuta.principale(["visura", "esito", "--richiesta", "a", "--aggiorna-annuncio", "house_1"]) == 1
    assert "Non scritto" in capsys.readouterr().out


def file_scritti() -> list[Path]:
    return [f for f in valuta.RADICE.rglob("*") if f.is_file()]


def test_cli_intestati_solo_a_video(rete, capsys):
    rete({"request_id": "p"}, {"status": "completed", "data": {"intestati": [PERSONA]}})
    assert valuta.principale(INTESTATI) == 0
    uscita = capsys.readouterr().out
    assert uscita.index("dati personali di terzi") < uscita.index("PERSONA DI PROVA")
    assert file_scritti() == []


def test_cli_intestati_salvati_solo_in_notes(rete, capsys):
    rete({"request_id": "p"}, {"status": "completed", "data": {"intestati": [PERSONA]}})
    assert valuta.principale([*INTESTATI, "--comune", "../../data", "--salva"]) == 0
    scritti = file_scritti()
    assert len(scritti) == 1 and scritti[0].parent == valuta.RADICE / "_notes" / "visure"
    assert json.loads(scritti[0].read_text(encoding="utf-8"))["intestati"][0]["nominativo"] == "PERSONA DI PROVA"


def test_la_cartella_degli_intestati_e_ignorata_da_git():
    assert "_notes/" in (RADICE / ".gitignore").read_text(encoding="utf-8").splitlines()


def test_cli_intestati_non_trapelano_da_esito(rete, capsys):
    rete(fatto(UNITA, intestati=[PERSONA]))
    assert valuta.principale(["visura", "esito", "--richiesta", "a"]) == 0
    uscita = capsys.readouterr().out
    assert "PERSONA" not in uscita and "1 intestati, non mostrati" in uscita


def test_cli_tempo_scaduto_dice_come_riprendere(rete, capsys):
    apri = rete({"request_id": "p"}, {"status": "processing"}, {"status": "completed", "data": {"intestati": [PERSONA]}})
    assert valuta.principale([*INTESTATI, "--secondi", "0"]) == 1
    assert "visura intestati --richiesta p" in capsys.readouterr().out
    assert valuta.principale(["visura", "intestati", "--richiesta", "p"]) == 0
    assert [r.get_method() for r in apri.richieste] == ["POST", "GET", "GET"]


def test_cli_intestati_identificativo_noto_anche_se_l_attesa_cade(rete, capsys):
    rete({"request_id": "p"}, TimeoutError())
    assert valuta.principale(INTESTATI) == 1
    assert "visura intestati --richiesta p" in capsys.readouterr().out


def test_l_applicazione_web_non_conosce_visura_api():
    """Il servizio interroga SISTER a nome di una persona: da `app/` non si raggiunge."""
    for f in (RADICE / "app" / "src").rglob("*.ts*"):
        contenuto = f.read_text(encoding="utf-8")
        assert V.VARIABILE_URL not in contenuto and "/visura/intestati" not in contenuto, f
