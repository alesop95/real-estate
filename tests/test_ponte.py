# -*- coding: utf-8 -*-
"""Il passaggio dei dati fra registro, applicazione e workbook."""

import json
import re
import sys
from pathlib import Path

import pytest

RADICE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RADICE / "src"))

from immobiliare import annunci as A  # noqa: E402
from immobiliare import calcoli as C  # noqa: E402
from immobiliare import comuni as M  # noqa: E402
from immobiliare import excel_builder as E  # noqa: E402
from immobiliare import omi as O  # noqa: E402
from immobiliare import ponte as T  # noqa: E402
from immobiliare import rischio as R  # noqa: E402
from immobiliare.annunci import Annuncio  # noqa: E402


def annuncio(**campi) -> Annuncio:
    base = dict(id="house_1", data="2026-12-01", comune="Prova", indirizzo="via delle prove 1",
                tipologia="Trilocale", mq=80, prezzo_richiesto=150_000, prezzo_obiettivo=131_313,
                rendita_catastale=500, categoria="A/3", canone_atteso_mese=600,
                agenzia="Agenzia Finta", contatto="persona@prova.invalid", note="chiamare persona")
    return Annuncio(**{**base, **campi})


def test_strategia_e_recapiti_non_escono():
    documento, _ = T.documento_da_registro([annuncio(link="https://prova.invalid/1")])
    testo = json.dumps(documento)
    for riservato in ("131313", "Agenzia Finta", "persona@prova.invalid", "chiamare"):
        assert riservato not in testo
    assert documento["immobili"][0]["prezzo"] == 150_000


def test_il_vuoto_del_regime_resta_ereditato():
    vuoto, _ = T.immobile_da_annuncio(annuncio())
    assert "prima_casa" not in vuoto["ipotesi"]["regime_acquisto"]
    detto, _ = T.immobile_da_annuncio(annuncio(prima_casa="NO", venditore_impresa="SI"))
    assert detto["ipotesi"]["regime_acquisto"] == {"nuova_costruzione": False, "prima_casa": False, "venditore_impresa": True}


def test_cio_che_manca_si_dichiara():
    immobile, assunti = T.immobile_da_annuncio(annuncio(categoria="", rendita_catastale=0))
    assert immobile["categoria"] == "A/2" and immobile["rendita_catastale"] == 0
    assert any("categoria" in a for a in assunti) and any("IMU" in a for a in assunti)


def test_l_aliquota_verificata_del_comune_entra():
    registro = {O.normalizza_comune("Prova"): M.Verifica(comune="Prova", aliquota_imu_altri=0.0106)}
    immobile, assunti = T.immobile_da_annuncio(annuncio(), registro)
    assert immobile["ipotesi"]["gestione"]["aliquota_imu"] == 0.0106
    assert not any("IMU" in a for a in assunti)


def test_gli_stati_e_la_forma_sono_quelli_dell_applicazione():
    ts = (RADICE / "app/src/condiviso/immobile.ts").read_text(encoding="utf-8")
    stati = re.search(r"STATI_IMMOBILE = \[([^\]]+)\]", ts).group(1)
    assert tuple(re.findall(r'"([^"]+)"', stati)) == T.STATI
    assert r"/^[A-C]\/\d{1,2}$/" in ts and T.FORMA_CATEGORIA.pattern == r"^[A-C]/\d{1,2}$"
    motore = (RADICE / "app/src/motore/parametri.generati.ts").read_text(encoding="utf-8")
    assert all(f'"{r}"' in motore for r in C.REGIMI)


def _scrivi(tmp_path, contenuto) -> Path:
    p = tmp_path / "app.json"
    p.write_text(contenuto if isinstance(contenuto, str) else json.dumps(contenuto), encoding="utf-8")
    return p


@pytest.mark.parametrize("contenuto", [
    "non json", "[]", {"formato": "altro"},
    {"formato": T.FORMATO, "versione": 99, "immobili": []},
    {"formato": T.FORMATO, "versione": 1, "immobili": [3]},
])
def test_un_documento_estraneo_si_rifiuta(tmp_path, contenuto):
    with pytest.raises(T.DocumentoNonValido):
        T.leggi_documento(_scrivi(tmp_path, contenuto))


def test_la_scelta_non_indovina():
    due = [{"id": "a", "titolo": "Via Roma"}, {"id": "b", "titolo": "Via Romagna"}]
    assert T.scegli(due, "b")["id"] == "b"
    assert T.scegli(due, "romagna")["id"] == "b"
    for chiave in ("", "via roma", "altro"):
        with pytest.raises(T.DocumentoNonValido):
            T.scegli(due, chiave)


def test_i_campi_malformati_valgono_come_nell_applicazione():
    valori = T.valori_per_workbook({"titolo": "x", "prezzo": "molto", "ipotesi": {
        "gestione": {"canone_mensile": "500", "regime": "inventato"}, "finanziamento": None}})
    assert valori["prezzo"] == 0 and valori["canone_mese"] == 0
    assert valori["regime_scelto"] == C.Gestione().regime
    assert valori["durata"] == C.Finanziamento().durata_anni


def test_dal_registro_al_workbook_passando_dall_applicazione(tmp_path):
    openpyxl = pytest.importorskip("openpyxl")
    documento, _ = T.documento_da_registro([annuncio(tipologia="=1+1")])
    documento["immobili"][0]["ipotesi"]["finanziamento"] = {"importo": 90_000, "tasso_annuo": 0.035}
    immobile = T.scegli(T.leggi_documento(_scrivi(tmp_path, documento)))
    percorso = tmp_path / "x.xlsx"
    E.genera(str(percorso))
    T.riempi_workbook(immobile, percorso)
    wb = openpyxl.load_workbook(percorso)

    def cella(nome):
        foglio, dove = next(iter(wb.defined_names[nome].destinations))
        return wb[foglio][dove]

    assert cella("prezzo").value == 150_000
    assert cella("mutuo_importo").value == 90_000 and cella("tasso").value == 0.035
    assert cella("canone_mese").value == 600
    assert cella("riferimento_immobile").data_type == "s"
    assert cella("riferimento_immobile").value.startswith("=1+1")


def test_ogni_regime_dell_applicazione_ha_un_valore_che_il_workbook_ammette():
    sorgente = (RADICE / "src/immobiliare/excel_builder.py").read_text(encoding="utf-8")
    ammessi = re.search(r"'\"(cedolare_libero,[^\"]+)\"'", sorgente).group(1).split(",")
    for regime in C.REGIMI:
        tradotto, avviso = T.regime_nel_workbook(regime)
        assert tradotto in ammessi
        assert bool(avviso) == (regime == "irpef_concordato")
        valori = T.valori_per_workbook({"ipotesi": {"gestione": {"regime": regime}}})
        assert valori["unita_breve"] == ("successiva" if regime == "breve_altre_unita" else "prima")
    valori = T.valori_per_workbook({"ipotesi": {"gestione": {"canone_mensile": 500, "regime": "irpef_concordato"}}})
    assert valori["canone_mese"] == 500 and valori["regime_scelto"] == "irpef_ordinario"


def test_i_limiti_dei_valori_sono_quelli_dell_applicazione():
    ts = (RADICE / "app/src/condiviso/ipotesi.ts").read_text(encoding="utf-8")
    tabella = ts.split("export const MASSIMI = {")[1].split("} as const;")[0]
    letti = {
        sezione: {c: float(v.replace("_", "")) for c, v in re.findall(r"(\w+): ([\d_.]+),", corpo)}
        for sezione, corpo in re.findall(r"(\w+): \{([^}]*)\}", tabella)
    }
    assert letti == T.MASSIMI


def test_un_valore_fuori_scala_si_riporta_nel_limite():
    valori = T.valori_per_workbook({"ipotesi": {
        "gestione": {"morosita": 3, "condominio_annuo": -10},
        "finanziamento": {"tasso_annuo": 3.2, "durata_anni": 22.5},
        "simulatore": {"gradini": [{"dal_mese": 12.6, "variazione": -4}]},
    }})
    assert valori["morosita_pct"] == 1 and valori["condominio"] == 0
    assert valori["tasso"] == 0.2 and valori["durata"] == 23
    assert valori["sim_gradino_mese_1"] == 13 and valori["sim_gradino_variazione_1"] == -0.2


def test_il_canone_libero_messo_da_parte_non_si_ricalcola():
    def valori(**gestione):
        return T.valori_per_workbook({"ipotesi": {"gestione": {"canone_mensile": 500, **gestione}}})

    concordato = valori(regime="cedolare_concordato", canone_libero_mensile=800)
    assert concordato["canone_mese"] == 800 and concordato["canone_conc_mese"] == 500
    # La colonna dell'IRPEF nel foglio legge il canone libero, e qui deve trovarci il concordato.
    assert valori(regime="irpef_concordato", canone_libero_mensile=800)["canone_mese"] == 500
    # Con un contratto libero comanda il canone che il motore usa, e un valore rotto si ignora.
    assert valori(canone_libero_mensile=800)["canone_mese"] == 500
    stimato = valori(regime="cedolare_concordato")["canone_mese"]
    for rotto in ("800", None, [], float("nan"), -3):
        assert valori(regime="cedolare_concordato", canone_libero_mensile=rotto)["canone_mese"] == stimato


def test_il_segno_del_canone_ripreso_avvisa_e_non_ferma(tmp_path, recwarn):
    pytest.importorskip("openpyxl")
    percorso = tmp_path / "x.xlsx"
    E.genera(str(percorso))
    recwarn.clear()
    for segno in (None, 3, ["canone_libero"], "altro"):
        T.riempi_workbook({"ipotesi": {"gestione": {"canone_mensile": 500, "canone_ripreso": segno}}}, percorso)
    assert not [w for w in recwarn if "copiato" in str(w.message)]
    with pytest.warns(UserWarning, match="il canone concordato è copiato da quello libero"):
        T.riempi_workbook({"ipotesi": {"gestione": {
            "canone_mensile": 500, "regime": "cedolare_concordato", "canone_ripreso": "canone_concordato"}}}, percorso)


def test_analisi_e_simulatore_arrivano_nel_workbook(tmp_path):
    openpyxl = pytest.importorskip("openpyxl")
    percorso = tmp_path / "x.xlsx"
    E.genera(str(percorso))
    T.riempi_workbook({"titolo": "x", "prezzo": 100_000, "ipotesi": {
        "gestione": {"canone_mensile": 600},
        "analisi": {"orizzonte_anni": 12.4, "canone_concordato_mensile": 480, "abitazione_principale": True,
                    "correlazione": 0.5, "inflazione": "alta", "reddito_altro": 18_000},
        "simulatore": {"effetto": "riduci_rata", "gradini": [{"dal_mese": 13, "variazione": 0.01}, "rotto",
                                                             {"dal_mese": 25, "variazione": 0.02}]},
    }}, percorso)
    wb = openpyxl.load_workbook(percorso)

    def valore(nome):
        foglio, dove = next(iter(wb.defined_names[nome].destinations))
        return wb[foglio][dove].value

    assert valore("orizzonte") == 12 and valore("canone_conc_mese") == 480
    assert valore("abitazione_principale") == "SI" and valore("corr_scenario") == 0.5
    assert valore("infl") == R.IpotesiDecisione().inflazione
    assert valore("reddito_altro") == 18_000
    assert valore("canone_alternativo") == 0, "un dato non dichiarato non eredita l'esempio del modello"
    assert valore("sim_effetto") == "riduci rata"
    assert [valore(f"sim_gradino_mese_{n}") for n in range(1, 7)] == [13, 25, None, None, None, None]


def _riga_di_comando(monkeypatch, tmp_path):
    sys.path.insert(0, str(RADICE / "tools"))
    import valuta
    monkeypatch.setattr(valuta, "ARCHIVIO", tmp_path / "annunci.csv")
    monkeypatch.setattr(valuta, "ESPORTAZIONE_APP", tmp_path / "per-app.json")
    return valuta


def test_i_comandi_portano_un_immobile_dal_registro_al_workbook(tmp_path, monkeypatch, capsys):
    valuta = _riga_di_comando(monkeypatch, tmp_path)
    assert valuta.principale(["app", "esporta"]) == 1
    registro = A.Registro(valuta.ARCHIVIO)
    registro.aggiungi(annuncio(prezzo_obiettivo=1234.0, agenzia="Agenzia-A"))
    registro.salva()
    assert valuta.principale(["app", "esporta", "--id", "altro"]) == 1
    assert valuta.principale(["app", "esporta"]) == 0
    testo = valuta.ESPORTAZIONE_APP.read_text(encoding="utf-8")
    assert "1234" not in testo and "Agenzia-A" not in testo

    documento = json.loads(testo)
    documento["immobili"][0]["ipotesi"]["gestione"]["regime"] = "irpef_concordato"
    capsys.readouterr()
    uscita = tmp_path / "x.xlsx"
    assert valuta.principale(["app", "workbook"]) == 2
    assert valuta.principale(["app", "workbook", "--file", str(_scrivi(tmp_path, documento)), "--output", str(uscita)]) == 0
    assert uscita.exists() and "IRPEF ordinaria" in capsys.readouterr().out
    assert valuta.principale(["app", "workbook", "--file", str(_scrivi(tmp_path, "[]")), "--output", str(uscita)]) == 1


@pytest.mark.parametrize("regime, avvisa", [
    ("cedolare_libero", False), ("cedolare_concordato", True), ("breve_prima_unita", True), ("irpef_ordinario", True)])
def test_app_workbook_dice_quali_fogli_non_seguono_il_regime(tmp_path, monkeypatch, capsys, regime, avvisa):
    valuta = _riga_di_comando(monkeypatch, tmp_path)
    # Qui conta che cosa si stampa: il workbook vero lo scrivono le altre prove.
    monkeypatch.setattr(valuta.E, "genera", lambda percorso: None)
    monkeypatch.setattr(valuta.B, "riempi_workbook", lambda immobile, percorso: T.valori_per_workbook(immobile))
    documento, _ = T.documento_da_registro([annuncio()])
    documento["immobili"][0]["ipotesi"]["gestione"]["regime"] = regime
    argomenti = ["app", "workbook", "--file", str(_scrivi(tmp_path, documento)), "--output", str(tmp_path / "x.xlsx")]
    assert valuta.principale(argomenti) == 0
    assert ("tassano comunque con la cedolare sul canone libero" in capsys.readouterr().out) == avvisa


def test_gli_avvisi_del_ponte_escono_come_gli_altri(tmp_path, monkeypatch, capsys, recwarn):
    valuta = _riga_di_comando(monkeypatch, tmp_path)
    documento, _ = T.documento_da_registro([annuncio()])
    documento["immobili"][0]["ipotesi"]["gestione"].update(
        regime="irpef_concordato", canone_ripreso="canone_concordato")
    argomenti = ["app", "workbook", "--file", str(_scrivi(tmp_path, documento)), "--output", str(tmp_path / "x.xlsx")]
    assert valuta.principale(argomenti) == 0
    uscita, errori = capsys.readouterr()
    assert "  Attenzione: il canone concordato è copiato da quello libero" in uscita
    assert "  Attenzione: il workbook non ha l'IRPEF con canone concordato" in uscita
    assert not errori and not [w for w in recwarn if "copiato" in str(w.message)]
