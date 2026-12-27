# -*- coding: utf-8 -*-
"""Test del simulatore del mutuo, della surroga e delle funzioni di analisi.

Fino al 25 dicembre 2026 questa parte del modello esisteva soltanto come formule del
workbook. I numeri della classe `EXCEL` sono quelli che Excel ha calcolato quel giorno sul
caso precaricato, letti dopo un ricalcolo completo cambiando gli ingressi indicati accanto a
ciascuno: la prova pretende che il motore li riproduca entro un miliardesimo relativo. Dove
il motore si discosta dal foglio di proposito, un test congela lo scarto e la sua ragione,
così che nessuno dei due possa spostarsi senza che si veda.

Si eseguono con `python -m pytest tests` dalla radice del progetto, oppure con
`python tests/test_simulatore.py` se pytest non è installato.
"""

from __future__ import annotations

import sys
from dataclasses import replace
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "src"))

from immobiliare import calcoli as C  # noqa: E402
from immobiliare import parametri as P  # noqa: E402
from immobiliare import rischio as R  # noqa: E402

RISALITA = (C.Gradino(25, 0.0126), C.Gradino(29, 0.0252), C.Gradino(33, 0.0378))


def vicini(a: float, b: float, tolleranza: float = 1e-9) -> bool:
    return abs(a - b) <= tolleranza * max(abs(a), abs(b), 1.0)


def operazione_del_foglio(**gestione) -> C.Operazione:
    """Il caso precaricato del workbook, compresi i duemila euro di altri costi."""
    valori = dict(canone_mensile=500.0, ricavi_lordi_brevi_annui=9_000.0)
    valori.update(gestione)
    return C.Operazione(
        immobile=C.Immobile(prezzo=120_000.0, rendita_catastale=450.0, categoria="A/3", superficie_mq=55),
        acquirente=C.Acquirente(prima_casa=True, prezzo_valore=True),
        finanziamento=C.Finanziamento(importo=90_000.0, tasso_annuo=0.032, durata_anni=25),
        gestione=C.Gestione(**valori),
        costi=C.CostiTrattativa(altri_costi=2_000.0),
    )


class EXCEL:
    """Quello che Excel calcola, letto il 25 dicembre 2026 dal workbook generato quel giorno."""

    # rata iniziale, interessi totali, interessi base, mesi, rata massima, massimo esborso, totale versato
    piano_base = (436.21108366196438, 40863.325098589121, 40863.32509858931, 300,
                  436.21108366196438, 436.21108366196438, 130863.32509858951)
    # risalita a tre gradini, riduci rata, 100 euro al mese e 10.000 al mese 37
    risalita_con_rimborsi = (436.21108366196438, 65363.9772023796, 40863.32509858931, 296,
                             595.35155075835644, 10692.38983233834, 155363.97720237984)
    # conversione composta, riduci durata, 150 euro al mese e 20.000 al mese 37
    composta = (434.03410124126793, 16909.113351612916, 40210.230372380378, 149,
                434.03410124126793, 20584.034101241268, 106909.11335161292)
    # gradini scritti fuori ordine, (40, +2%) e poi (13, +1%), riduci rata
    fuori_ordine = (436.21108366196438, 54437.33051910565, 40863.32509858931, 300,
                    483.34304692764641, 483.34304692764641, 144437.33051910606)
    # la stessa risalita con riduci durata: il piano non si chiude
    aperto_interessi = 322563.3387427213
    aperto_debito = 203182.01858497647
    aperto_versato = 209381.32015774408

    # ricavo, costi, noi, imposta, utile, rata, cash flow, rendimento, dscr, valore, patrimonio
    scenari = {
        "pessimistico": (3519.0, 3530.16, -11.159999999999854, 738.99, -750.14999999999986,
                         6126.2489469170141, -6876.3989469170137, -0.0057021127804403422,
                         -0.0018216693602724119, 93338.563127897578, 90538.406234060647),
        "base": (5335.0, 3530.16, 1804.8400000000001, 1120.35, 684.49000000000024,
                 5234.5330039435721, -4550.0430039435723, 0.0052030116337847257,
                 0.34479484581342346, 196872.71933576756, 190966.53775569453),
        "ottimistico": (6325.0, 3530.16, 2794.84, 1328.25, 1466.5900000000001,
                        4954.5590342812675, -3487.9690342812673, 0.011147985846385395,
                        0.56409460068234574, 251253.35155850567, 243715.75101175049),
    }
    # variazione, imposte, costo totale, utile netto secondo il foglio
    prezzi = (
        (-0.20, 1139.5, 106678.1, 1124.4900000000002),
        (-0.10, 1139.5, 119117.3, 904.49000000000024),
        (0.0, 1139.5, 131556.5, 684.49000000000024),
        (0.10, 1139.5, 143995.7, 464.49000000000024),
    )
    prezzo_massimo = 43445.24839457724
    quota_costi, costi_fissi, costi_annui = 0.0366, 7164.5, 0.018333333333333333
    # senza prezzo-valore il foglio non chiude, e lo dichiara nella cella dello scarto
    prezzo_massimo_senza_pv = 43557.857331455729
    scarto_senza_pv = -9.8584592648477687e-05
    # foglio Confronto affitto, riletto lo stesso giorno dopo averne corretto i costi annui:
    # ingressi cambiati, costi del proprietario, patrimonio comprando, affittando, differenza
    confronto = {
        "precaricato": ({}, 4250.16, 190966.53775569447, 254507.55368770272, -63541.015932008246),
        "casa propria": (
            {"abitazione_principale": True}, 3600.0, 190966.53775569447, 200053.59486150605, -9087.0571058115747),
        "interessi oltre il massimale": (
            {"abitazione_principale": True, "finanziamento.importo": 110_000.0, "finanziamento.tasso_annuo": 0.045},
            3600.0, 190966.53775569436, 219234.2783700563, -28267.740614361945),
        "massimale dimezzato": (
            {"abitazione_principale": True, "acquirente.quota": 0.5},
            3600.0, 190966.53775569447, 202530.55126836622, -11564.013512671751),
        "orizzonte zero": (
            {"abitazione_principale": True, "orizzonte_anni": 0}, 3600.0, 26400.0, 41556.5, -15156.5),
        "un anno": (
            {"abitazione_principale": True, "orizzonte_anni": 1},
            3600.0, 31117.3749656586, 45095.561576669432, -13978.186611010831),
        "oltre la durata": (
            {"abitazione_principale": True, "orizzonte_anni": 30},
            3600.0, 210842.48838963034, 233708.13301153103, -22865.64462190069),
        "durata corta": (
            {"abitazione_principale": True, "finanziamento.durata_anni": 10, "orizzonte_anni": 12},
            3600.0, 147623.34488708025, 159470.05628973921, -11846.711402658955),
        "inflazione zero": (
            {"abitazione_principale": True, "inflazione": 0.0},
            3600.0, 190966.53775569447, 230883.20426809226, -39916.666512397787),
        "senza mutuo": (
            {"abitazione_principale": True, "finanziamento.importo": 0.0},
            3600.0, 190966.53775569453, 272939.37854240008, -81972.84078670555),
        "di lusso": (
            {"abitazione_principale": True, "immobile.categoria": "A/1", "immobile.rendita_catastale": 1_500.0},
            4660.0, 190966.53775569447, 321158.5098357583, -130191.97208006383),
        "di lusso sotto la detrazione": (
            {"abitazione_principale": True, "immobile.categoria": "A/1", "immobile.rendita_catastale": 200.0},
            3600.0, 190966.53775569447, 209686.37693797873, -18719.839182284253),
        "portafoglio in perdita": (
            {"abitazione_principale": True, "rendimento_portafoglio": -0.03},
            3600.0, 190966.53775569447, 37083.594940426345, 153882.94281526812),
    }

    # come "casa propria", con la polizza da 180 euro pagata in un premio unico: patrimonio affittando
    confronto_premio_unico = 200672.07204137588

    # effettivo, costi, imposta, rata, cash flow, cumulato, valore, debito
    cash_flow = {
        1: (5335.0, 3530.16, 1120.35, 5234.5330039435721, -4550.0430039435723, -46106.543003943574, 122400.0, 87610.6250343414),
        2: (5335.0, 3600.7632, 1120.35, 5234.5330039435721, -4620.6462039435719, -50727.189207887146, 124848.0, 85143.658628281439),
        10: (5335.0, 4218.8679820477364, 1120.35, 5234.5330039435721, -5238.750985991308, -90409.5971238703, 146279.33039937084, 62294.404597408342),
        25: (5335.0, 5678.04084060746, 1120.35, 5234.5330039435721, -6697.9238445510327, -180125.65796956982, 196872.71933576756, 0.0),
    }
    flusso_finale = 184268.61391114345
    tir, van, cassa, multiplo = 0.0040376936365975613, -44515.070747890735, -138569.15796956982, 1.2608708574139944
    # orizzonte 4, indicizzazione 1%, rivalutazione 5%, abitazione principale, quota 50%
    quattro_anni = (5496.655835, 3746.2340332799995, 1154.2977253499998, 380.0, -4258.4089275735714)
    quattro_anni_flusso = 53540.622571954795


def _sintesi(e: C.EsitoSimulazione) -> tuple:
    return (e.rata_iniziale, e.interessi_totali, e.interessi_piano_base, e.mesi_effettivi,
            e.rata_massima, e.massimo_esborso, e.totale_pagato)


# --- simulatore -----------------------------------------------------------

def test_senza_rimborsi_riproduce_il_piano_di_ammortamento():
    # Nelle due modalità, perché senza eventi la scelta fra rata e durata non esiste.
    for importo, tasso, anni in ((90_000.0, 0.032, 25), (96_000.0, 0.0, 10), (250_000.0, 0.071, 40), (1_000.0, 0.03, 1)):
        piano = C.piano_ammortamento(importo, tasso, anni)
        for effetto in C.EFFETTI_RIMBORSO:
            esito = C.simula_mutuo(importo, tasso, anni * 12, C.IpotesiSimulatore(effetto=effetto))
            assert len(esito.rate) == len(piano)
            for r, p in zip(esito.rate, piano):
                assert (r.mese, r.anno) == (p.numero, p.anno)
                assert vicini(r.rata, p.rata) and vicini(r.interessi, p.quota_interessi)
                assert vicini(r.quota_capitale, p.quota_capitale)
                assert abs(r.debito_residuo - p.debito_residuo) <= 1e-9 * importo
            assert esito.si_chiude and esito.debito_finale == 0
            assert abs(esito.interessi_risparmiati) < 1e-6


def test_simulatore_coincide_con_excel():
    casi = [
        (C.IpotesiSimulatore(), EXCEL.piano_base),
        (C.IpotesiSimulatore(effetto="riduci_rata", versamento_mensile=100, versamento_unico=10_000, gradini=RISALITA),
         EXCEL.risalita_con_rimborsi),
        (C.IpotesiSimulatore(conversione="composta", versamento_mensile=150, versamento_unico=20_000), EXCEL.composta),
        (C.IpotesiSimulatore(effetto="riduci_rata", gradini=(C.Gradino(40, 0.02), C.Gradino(13, 0.01))),
         EXCEL.fuori_ordine),
    ]
    for ipotesi, atteso in casi:
        trovato = _sintesi(C.simula_mutuo(90_000, 0.032, 300, ipotesi))
        for t, a in zip(trovato, atteso):
            assert vicini(t, a), (ipotesi, t, a)


def test_piano_che_non_si_chiude_conta_tutto_il_debito():
    # Fino al 25 dicembre 2026 il foglio leggeva il debito minimo invece del finale e sommava
    # i soli interessi pagati: era il foglio a sbagliare, ed è stato corretto.
    e = C.simula_mutuo(90_000, 0.032, 300, C.IpotesiSimulatore(gradini=RISALITA))
    assert not e.si_chiude and e.mesi_effettivi == C.MESI_MASSIMI_SIMULAZIONE
    assert vicini(e.totale_pagato, EXCEL.aperto_versato)
    assert vicini(e.interessi_totali, EXCEL.aperto_interessi)
    assert vicini(e.debito_finale, EXCEL.aperto_debito)
    assert vicini(e.totale_pagato + e.debito_finale, 90_000 + e.interessi_totali)


def test_il_versamento_non_supera_mai_il_debito():
    e = C.simula_mutuo(90_000, 0.032, 300, C.IpotesiSimulatore(versamento_unico=1_000_000, mese_versamento_unico=3))
    assert e.mesi_effettivi == 3 and e.si_chiude
    assert vicini(e.totale_pagato, 90_000 + e.interessi_totali)
    assert e.mesi_risparmiati == 297


def test_gradino_oltre_il_piano_e_versamento_mai_raggiunto_non_hanno_effetto():
    base = C.simula_mutuo(90_000, 0.032, 300)
    oltre = C.simula_mutuo(90_000, 0.032, 300, C.IpotesiSimulatore(
        gradini=(C.Gradino(301, 0.05),), versamento_unico=5_000, mese_versamento_unico=400))
    assert oltre == base


def test_il_tasso_non_scende_sotto_zero():
    e = C.simula_mutuo(90_000, 0.01, 120, C.IpotesiSimulatore(effetto="riduci_rata", gradini=(C.Gradino(13, -0.05),)))
    assert e.rate[12].tasso_annuo == 0 and e.rate[12].interessi == 0
    assert e.si_chiude and e.mesi_effettivi == 120


def test_mutuo_assente_o_senza_durata():
    assente = C.simula_mutuo(0, 0.03, 300)
    assert assente.rate == [] and assente.si_chiude and assente.interessi_piano_base == 0
    senza_durata = C.simula_mutuo(90_000, 0.03, 0)
    assert senza_durata.rate == [] and not senza_durata.si_chiude
    assert senza_durata.debito_finale == 90_000


# --- surroga --------------------------------------------------------------

def test_surroga_allo_stesso_tasso_non_cambia_nulla():
    e = C.surroga(90_000, 0.032, 300, 61, 0.032)
    assert abs(e.risparmio_totale) < 1e-6 and vicini(e.rata_nuova, e.rata_attuale)
    assert e.mese_pareggio is None
    assert len(e.rate) == 300 and [r.mese for r in e.rate] == list(range(1, 301))


def test_surroga_risparmio_e_pareggio_esatti():
    e = C.surroga(90_000, 0.045, 300, 61, 0.03, costi=1_000)
    piano = C.piano_ammortamento(90_000, 0.045, 25)
    debito = piano[59].debito_residuo
    assert vicini(e.debito_trasferito, debito)
    assert vicini(e.rata_nuova, C.rata_francese(debito, 0.03, 20))
    # A durata invariata gli interessi evitati sono la differenza di rata per i mesi che restano.
    assert vicini(e.risparmio_totale, (e.rata_attuale - e.rata_nuova) * 240 - 1_000, 1e-8)
    nuovo = C.piano_ammortamento(debito, 0.03, 20)

    def evitati(mesi):
        return sum(p.quota_interessi for p in piano[60:60 + mesi]) - sum(p.quota_interessi for p in nuovo[:mesi])

    mesi = e.mese_pareggio - 61 + 1
    assert evitati(mesi) > 1_000 > evitati(mesi - 1)


def test_surroga_che_allunga_puo_abbassare_la_rata_e_costare_di_piu():
    e = C.surroga(90_000, 0.035, 300, 181, 0.033, nuovi_mesi=360)
    assert e.risparmio_rata > 0 > e.risparmio_totale
    assert len(e.rate) == 180 + 360
    # Nei primi mesi il tasso più basso evita interessi, ma il piano finisce in perdita: un
    # pareggio al primo mese accanto a un risparmio negativo sarebbe una risposta falsa.
    assert e.mese_pareggio is None


def test_surroga_dopo_il_pareggio_il_vantaggio_non_si_perde_piu():
    for tasso, mesi, costi in ((0.02, 0, 500.0), (0.02, 360, 500.0), (0.03, 300, 0.0), (0.034, 360, 0.0), (0.01, 480, 2_000.0)):
        e = C.surroga(90_000, 0.035, 300, 61, tasso, mesi, costi)
        assert (e.mese_pareggio is None) == (e.risparmio_totale <= C.DEBITO_ESTINTO)
        if e.mese_pareggio is None:
            continue
        vecchio = C.simula_mutuo(90_000, 0.035, 300).rate[60:]
        nuovo = e.rate[60:]
        for k in range(e.mese_pareggio - 61, max(len(vecchio), len(nuovo))):
            assert sum(r.interessi for r in vecchio[:k + 1]) - sum(r.interessi for r in nuovo[:k + 1]) > costi


def test_surroga_senza_debito_da_trasferire():
    assert C.surroga(90_000, 0.03, 300, 301, 0.02) is None
    assert C.surroga(90_000, 0.03, 300, 0, 0.02) is None
    assert C.surroga(0, 0.03, 300, 10, 0.02) is None
    assert C.surroga(90_000, 0.03, 0, 1, 0.02) is None
    assert C.surroga(90_000, 0.03, 300, 1, 0.0).rata_nuova == 300.0


# --- regimi di locazione --------------------------------------------------

def test_regimi_coincidono_con_il_foglio_dove_le_ipotesi_coincidono():
    analisi = C.IpotesiAnalisi(canone_concordato_mensile=420.0)
    righe = {r.regime: r for r in C.confronto_regimi(operazione_del_foglio(), analisi).righe}
    assert vicini(righe["cedolare_libero"].conto.utile_netto, 684.49000000000024)
    assert vicini(righe["cedolare_concordato"].conto.utile_netto, 665.63999999999976)
    # Sulla breve il condominio è tutto del proprietario: con la quota della lunga il confronto
    # la premierebbe di 720 euro l'anno.
    assert vicini(righe["breve_prima_unita"].conto.utile_netto, 1509.8400000000001)


def test_condominio_intero_sulla_breve_anche_nel_tornado():
    op = operazione_del_foglio(regime="breve_prima_unita")
    voce = next(v for v in R.tornado(R.base_da_operazione(op)) if v.variabile == "Spese condominiali")
    assert vicini(voce.ampiezza, 1_200 * 2 * R.SCOSTAMENTO_TORNADO)


def test_regimi_ordinati_e_riga_scelta_uguale_al_conto_economico():
    analisi = C.IpotesiAnalisi(canone_concordato_mensile=420.0)
    for regime in C.REGIMI:
        op = operazione_del_foglio(regime=regime)
        esito = C.confronto_regimi(op, analisi)
        assert [r.posizione for r in esito.righe] == [1, 2, 3, 4, 5, 6]
        utili = [r.conto.utile_netto for r in esito.righe]
        assert utili == sorted(utili, reverse=True)
        scelta = next(r for r in esito.righe if r.scelto)
        v = C.valuta_operazione(op, analisi)
        assert scelta.regime == regime and scelta.conto == v.conto
        assert scelta.cash_flow == v.metriche.cash_flow_annuo and not scelta.canone_presunto


def test_un_ricavo_non_dichiarato_non_e_una_perdita():
    esito = C.confronto_regimi(operazione_del_foglio(ricavi_lordi_brevi_annui=0.0))
    assert esito.confrontabili == 4 and esito.migliore is not None
    for r in esito.righe[4:]:
        assert r.regime.startswith("breve") and not r.confrontabile
        assert r.posizione is None and "non dichiarati" in r.motivo
    vuoto = C.confronto_regimi(operazione_del_foglio(canone_mensile=0.0, ricavi_lordi_brevi_annui=0.0))
    assert vuoto.confrontabili == 0 and vuoto.migliore is None
    assert [r.regime for r in vuoto.righe] == list(C.REGIMI)


def test_canone_dell_altra_forma_dichiarato_presunto():
    righe = {r.regime: r for r in C.confronto_regimi(operazione_del_foglio()).righe}
    assert righe["cedolare_concordato"].canone_presunto and righe["irpef_concordato"].canone_presunto
    assert not righe["cedolare_libero"].canone_presunto
    concordato = operazione_del_foglio(regime="cedolare_concordato")
    righe = {r.regime: r for r in C.confronto_regimi(concordato).righe}
    assert righe["irpef_ordinario"].canone_presunto and not righe["irpef_concordato"].canone_presunto


# --- proiezione -----------------------------------------------------------

def test_proiezione_coincide_con_excel():
    p = C.proiezione_cash_flow(operazione_del_foglio())
    assert len(p.anni) == 26 and p.anni[0].flusso == p.anni[0].cash_flow_cumulato
    for anno, atteso in EXCEL.cash_flow.items():
        r = p.anni[anno]
        trovato = (r.ricavo_effettivo, r.costi_operativi, r.imposta, r.rata, r.cash_flow,
                   r.cash_flow_cumulato, r.valore_immobile)
        for t, a in zip(trovato, atteso):
            assert vicini(t, a), (anno, t, a)
        assert abs(r.debito_residuo - atteso[7]) < 1e-6
    assert vicini(p.anni[25].flusso, EXCEL.flusso_finale)
    assert vicini(p.cassa_cumulata, EXCEL.cassa) and vicini(p.van, EXCEL.van)
    assert vicini(p.multiplo, EXCEL.multiplo) and p.imposta_plusvalenza == 0
    # Il tasso interno viene da due algoritmi diversi, ciascuno con la propria soglia di arresto.
    assert abs(p.tir - EXCEL.tir) < 1e-7


def test_proiezione_con_detrazione_indicizzazione_e_plusvalenza():
    op = operazione_del_foglio()
    op.acquirente.quota = 0.5
    analisi = C.IpotesiAnalisi(orizzonte_anni=4, indicizzazione_canone=0.01, rivalutazione_immobile=0.05,
                               abitazione_principale=True)
    p = C.proiezione_cash_flow(op, analisi)
    r = p.anni[4]
    for t, a in zip((r.ricavo_effettivo, r.costi_operativi, r.imposta, r.detrazione, r.cash_flow), EXCEL.quattro_anni):
        assert vicini(t, a)
    # Il foglio tassa la plusvalenza anche se ci si è vissuti; la legge no, e il motore la esclude.
    attesa = max(145860.75 - 131556.5, 0) * P.PLUSVALENZA.imposta_sostitutiva
    assert p.imposta_plusvalenza == 0
    assert vicini(r.flusso - attesa, EXCEL.quattro_anni_flusso)
    locato = C.proiezione_cash_flow(op, replace(analisi, abitazione_principale=False))
    assert vicini(locato.imposta_plusvalenza, attesa) and locato.anni[1].detrazione == 0


def test_proiezione_oltre_la_fine_del_mutuo():
    op = operazione_del_foglio()
    op.finanziamento.durata_anni = 10
    p = C.proiezione_cash_flow(op, C.IpotesiAnalisi(orizzonte_anni=12))
    assert p.anni[10].rata > 0 and p.anni[11].rata == 0
    assert p.anni[11].debito_residuo < 1e-6


def test_proiezione_senza_mutuo_e_senza_durata():
    op = operazione_del_foglio()
    op.finanziamento.importo = 0.0
    p = C.proiezione_cash_flow(op)
    assert all(a.rata == 0 and a.debito_residuo == 0 for a in p.anni)
    op = operazione_del_foglio()
    op.finanziamento.durata_anni = 0
    assert C.proiezione_cash_flow(op).anni[-1].debito_residuo == 90_000
    # La simulazione del rischio deve dire lo stesso, o il patrimonio finale salirebbe del debito.
    ferma = R.scenario(R.base_da_operazione(op), R.Incertezze(), R.Estrazione(0, 0, 0, 0, 0, 0.5))
    assert ferma.debito_residuo == 90_000


def test_tir_assente_quando_ogni_flusso_e_in_uscita():
    # Zero direbbe che il capitale torna indietro; qui non torna niente, e il foglio scrive
    # che il tasso non è calcolabile.
    analisi = C.IpotesiAnalisi(orizzonte_anni=3, rivalutazione_immobile=-0.20)
    p = C.proiezione_cash_flow(operazione_del_foglio(), analisi)
    assert all(a.flusso < 0 for a in p.anni) and p.tir is None


def test_anno_di_rientro():
    op = operazione_del_foglio(canone_mensile=4_000.0)
    p = C.proiezione_cash_flow(op)
    assert p.anni[p.anno_rientro].cash_flow_cumulato >= 0 > p.anni[p.anno_rientro - 1].cash_flow_cumulato
    assert C.proiezione_cash_flow(operazione_del_foglio()).anno_rientro is None


# --- prezzo ---------------------------------------------------------------

def test_confronto_con_l_affitto_coincide_con_excel():
    for nome, (cambi, *atteso) in EXCEL.confronto.items():
        operazione = operazione_del_foglio()
        analisi = C.IpotesiAnalisi(canone_alternativo_mensile=550.0)
        for percorso, valore in cambi.items():
            gruppo, _, campo = percorso.partition(".")
            if campo:
                setattr(getattr(operazione, gruppo), campo, valore)
            else:
                analisi = replace(analisi, **{percorso: valore})
        e = C.confronto_compra_o_affitta(operazione, analisi)
        trovato = (e.costi_proprietario, e.patrimonio_comprando, e.patrimonio_affittando, e.differenza)
        assert all(map(vicini, trovato, atteso)), f"{nome}: {trovato} invece di {atteso}"


def test_il_premio_unico_della_polizza_e_la_sola_distanza_dal_foglio():
    # Il motore non conosce la forma a premio unico, che nel foglio entra nell'esborso: lo scarto
    # deve valere esattamente quel premio, versato al rogito come qualunque altro costo.
    analisi = C.IpotesiAnalisi(canone_alternativo_mensile=550.0, abitazione_principale=True)
    operazione = operazione_del_foglio()
    senza = C.confronto_compra_o_affitta(operazione, analisi).patrimonio_affittando
    operazione.costi.altri_costi += 180.0
    con_premio = C.confronto_compra_o_affitta(operazione, analisi).patrimonio_affittando
    assert vicini(con_premio, EXCEL.confronto_premio_unico) and con_premio > senza


def test_chi_abita_paga_il_condominio_intero_e_non_la_gestione_della_locazione():
    analisi = C.IpotesiAnalisi(canone_alternativo_mensile=550.0, abitazione_principale=True)
    atteso = C.costi_di_chi_abita(operazione_del_foglio(), analisi)
    for gestione in (
        {"quota_condominio_a_carico_proprietario": 0.0},
        {"gestione_su_canone": 0.2},
        {"regime": "breve_prima_unita"},
        {"canone_mensile": 0.0},
    ):
        assert C.costi_di_chi_abita(operazione_del_foglio(**gestione), analisi) == atteso, gestione
    assert vicini(C.costi_di_chi_abita(operazione_del_foglio(condominio_annuo=1_300.0), analisi), atteso + 100)


def test_prezzo_massimo_coincide_con_excel():
    m = C.prezzo_massimo(operazione_del_foglio())
    assert vicini(m.prezzo, EXCEL.prezzo_massimo) and m.raggiungibile
    assert vicini(m.quota_costi_sul_prezzo, EXCEL.quota_costi)
    assert vicini(m.costi_fissi, EXCEL.costi_fissi)
    assert vicini(m.costi_annui_sul_prezzo, EXCEL.costi_annui)
    assert vicini(m.costo_totale_sostenibile, 17112.250000000007)
    assert abs(m.scarto_verifica) < 1e-12


def test_prezzo_massimo_risolve_anche_il_minimo_di_legge():
    # Il foglio qui dà 43.557 euro e uno scarto diverso da zero, che è il modo in cui dichiara
    # di non aver risolto il tratto in cui il registro è quello minimo.
    op = operazione_del_foglio()
    op.acquirente.prezzo_valore = False
    m = C.prezzo_massimo(op)
    assert m.registro_al_minimo and abs(m.scarto_verifica) < 1e-12
    foglio = C.valuta_operazione(C._a_prezzo(op, EXCEL.prezzo_massimo_senza_pv)).metriche.rendimento_netto
    assert vicini(foglio - 0.04, EXCEL.scarto_senza_pv)
    assert m.prezzo < EXCEL.prezzo_massimo_senza_pv


def test_prezzo_massimo_si_verifica_in_ogni_regime_di_acquisto():
    for impresa in (False, True):
        for prima_casa in (False, True):
            for prezzo_valore in (False, True):
                for categoria in ("A/2", "A/1"):
                    for canone in (300.0, 900.0, 3_000.0):
                        op = operazione_del_foglio(canone_mensile=canone)
                        op.immobile.venditore_impresa = impresa
                        op.immobile.categoria = categoria
                        op.acquirente = C.Acquirente(prima_casa=prima_casa, prezzo_valore=prezzo_valore)
                        m = C.prezzo_massimo(op)
                        if m.prezzo > 0:
                            assert abs(m.scarto_verifica) < 1e-12


def test_prezzo_massimo_negativo_o_assente():
    m = C.prezzo_massimo(operazione_del_foglio(), C.IpotesiAnalisi(rendimento_obiettivo=0.5))
    assert m.prezzo < 0 and not m.raggiungibile
    m = C.prezzo_massimo(operazione_del_foglio(), C.IpotesiAnalisi(rendimento_obiettivo=-0.9))
    assert m.prezzo is None and m.scarto_verifica is None and not m.raggiungibile
    m = C.prezzo_massimo(operazione_del_foglio(), C.IpotesiAnalisi(rendimento_obiettivo=0.0))
    assert m.costo_totale_sostenibile is None and m.prezzo > 0


def test_sensibilita_al_prezzo_coincide_con_excel():
    righe = {r.variazione: r for r in C.sensibilita_prezzo(operazione_del_foglio())}
    assert tuple(righe) == C.VARIAZIONI_PREZZO
    for variazione, imposte, costo, utile in EXCEL.prezzi:
        r = righe[variazione]
        assert vicini(r.imposte, imposte) and vicini(r.costo_totale, costo) and vicini(r.utile_netto, utile)


# --- scenari --------------------------------------------------------------

def test_scenari_coincidono_con_excel():
    esiti = C.scenari(operazione_del_foglio())
    assert [e.nome for e in esiti] == ["pessimistico", "base", "ottimistico"]
    for e in esiti:
        trovato = (e.ricavo_effettivo, e.costi_operativi, e.noi, e.imposta, e.utile_netto, e.rata_annua,
                   e.cash_flow, e.rendimento_netto, e.dscr, e.valore_finale, e.patrimonio_netto)
        for t, a in zip(trovato, EXCEL.scenari[e.nome]):
            assert vicini(t, a), (e.nome, t, a)


def test_scenari_debito_uguale_alla_formula_chiusa():
    op = operazione_del_foglio()
    for e in C.scenari(op, C.IpotesiAnalisi(orizzonte_anni=10)):
        assert vicini(e.debito_residuo, R.debito_residuo(90_000, e.tasso_annuo, 25, 10))


def test_scenari_sulla_breve_muovono_i_ricavi_e_il_tasso_si_ferma_a_zero():
    op = operazione_del_foglio(regime="breve_prima_unita")
    op.finanziamento.tasso_annuo = 0.002
    pessimistico, base, ottimistico = C.scenari(op)
    assert vicini(pessimistico.ricavo_effettivo, 9_000 * 0.85) and vicini(base.ricavo_effettivo, 9_000)
    assert ottimistico.tasso_annuo == 0 and vicini(ottimistico.rata_annua, 90_000 / 25)


# --- predefiniti e base della simulazione ---------------------------------

def test_costi_di_trattativa_uguali_ai_predefiniti_del_motore():
    op = operazione_del_foglio()
    op.costi = C.CostiTrattativa()
    assert C.valuta_operazione(op).costo == C.costo_operazione(op.immobile, op.acquirente, op.finanziamento)


def test_regimi_elencati_sono_quelli_riconosciuti():
    for regime in C.REGIMI:
        C.aliquota_regime(regime)


def test_base_del_rischio_uguale_al_foglio_e_coerente_in_ogni_regime():
    base = R.base_da_operazione(operazione_del_foglio(), R.IpotesiDecisione())
    assert vicini(R.cash_flow_riferimento(base), -4550.0430039435723)
    ferma = R.Estrazione(0, 0, 0, 0, 0, 0.5)
    for regime in C.REGIMI:
        op = operazione_del_foglio(regime=regime)
        analisi = R.IpotesiDecisione(prob_morosita_grave=0.0, rendimento_portafoglio=0.05)
        base = R.base_da_operazione(op, analisi)
        atteso = C.valuta_operazione(op, analisi).metriche.cash_flow_annuo
        assert base.rendimento_portafoglio == 0.05
        assert vicini(R.cash_flow_riferimento(base), atteso)
        assert vicini(R.scenario(base, analisi, ferma).cash_flow, atteso)


if __name__ == "__main__":
    falliti = 0
    for nome, prova in sorted(globals().items()):
        if nome.startswith("test_") and callable(prova):
            try:
                prova()
                print(f"passato  {nome}")
            except AssertionError as errore:
                falliti += 1
                print(f"FALLITO  {nome}: {errore}")
    raise SystemExit(1 if falliti else 0)
