# -*- coding: utf-8 -*-
"""Funzioni di calcolo pure per la valutazione di un immobile residenziale.

Il modulo non conosce Excel e non legge file: prende numeri, restituisce numeri.
Serve a due scopi, tenere il dominio verificabile con i test e produrre il
riepilogo testuale della CLI, mentre il workbook generato da `excel_builder`
replica le stesse regole in formule vive, così che chi apre il file possa
cambiare gli input senza rieseguire Python.
"""

from __future__ import annotations

from dataclasses import dataclass, field, replace
from typing import Iterable, Sequence

from . import parametri as P

IMPOSTE_LUSSO = P.IMPOSTE_TRASFERIMENTO.categorie_escluse_prima_casa


# ---------------------------------------------------------------------------
# Descrizione dell'operazione
# ---------------------------------------------------------------------------

@dataclass
class Immobile:
    """Dati dell'immobile e del prezzo trattato."""

    prezzo: float
    rendita_catastale: float = 0.0
    categoria: str = "A/2"
    superficie_mq: float = 0.0
    comune: str = ""
    nuova_costruzione: bool = False
    venditore_impresa: bool = False
    """Vero se si compra da impresa costruttrice con vendita soggetta a IVA.

    L'IVA si applica quando la cessione avviene entro cinque anni dall'ultimazione
    dei lavori, o oltre i cinque anni se l'impresa opta per l'imponibilita' in atto.
    Fuori da questi casi la cessione è esente e si torna all'imposta di registro.
    """


@dataclass
class Acquirente:
    """Posizione soggettiva di chi compra, che determina le agevolazioni."""

    prima_casa: bool = True
    quota: float = 1.0
    """Quota di acquisto, fra 0 e 1. In acquisto congiunto vale 0,5 per ciascuno."""
    residenza_gia_nel_comune: bool = False
    eta: int = 35
    isee: float = 0.0
    reddito_imponibile_irpef: float = 30_000.0
    possiede_altra_prima_casa: bool = False
    prezzo_valore: bool = True
    """Se chiedere al notaio la tassazione sul valore catastale invece che sul prezzo."""


@dataclass
class Finanziamento:
    """Condizioni del mutuo ipotecario."""

    importo: float = 0.0
    tasso_annuo: float = 0.032
    durata_anni: int = 25
    tipo: str = "fisso"
    spread: float = 0.0
    istruttoria: float = 500.0
    perizia: float = 300.0
    polizza_annua: float = 180.0
    notaio_atto_mutuo: float = 1_000.0


@dataclass
class Gestione:
    """Assunzioni sulla gestione dell'immobile quando viene messo a reddito."""

    canone_mensile: float = 0.0
    regime: str = "cedolare_libero"
    """Uno fra cedolare_libero, cedolare_concordato, irpef_ordinario,
    irpef_concordato, breve_prima_unita, breve_altre_unita."""
    mesi_sfitto_annui: float = 1.0
    morosita: float = 0.03
    condominio_annuo: float = 1_200.0
    quota_condominio_a_carico_proprietario: float = 0.4
    """Vale per la locazione lunga. Sulla breve il condominio resta tutto al proprietario."""
    manutenzione_su_valore: float = 0.01
    assicurazione_annua: float = 200.0
    aliquota_imu: float = P.IMU.aliquota_base
    gestione_su_canone: float = 0.0
    ricavi_lordi_brevi_annui: float = 0.0
    costi_variabili_brevi: float = P.COSTI.costi_variabili_affitto_breve_su_ricavi


# ---------------------------------------------------------------------------
# Base imponibile e imposte di trasferimento
# ---------------------------------------------------------------------------

def valore_catastale(rendita: float, prima_casa: bool) -> float:
    """Base imponibile del registro con la regola prezzo-valore.

    Rendita rivalutata del cinque per cento, moltiplicata per 110 se l'acquisto è
    agevolato prima casa e per 120 negli altri casi.
    """
    t = P.IMPOSTE_TRASFERIMENTO
    moltiplicatore = t.moltiplicatore_prima_casa if prima_casa else t.moltiplicatore_ordinario
    return rendita * t.rivalutazione_rendita * moltiplicatore


def agevolazione_applicabile(immobile: Immobile, acquirente: Acquirente) -> bool:
    """Vero se l'agevolazione prima casa spetta davvero.

    Non basta che l'acquirente la chieda: le categorie A/1, A/8 e A/9 ne sono escluse
    per definizione, e l'esclusione si riflette anche sul moltiplicatore catastale,
    che torna a centoventi. Tenere la verifica in una funzione sola evita che il
    moltiplicatore e l'aliquota si disallineino, che è il modo tipico in cui questo
    errore si presenta.
    """
    di_lusso = immobile.categoria in IMPOSTE_LUSSO
    return acquirente.prima_casa and not di_lusso


def base_imponibile_registro(immobile: Immobile, acquirente: Acquirente) -> float:
    """Sceglie fra valore catastale e prezzo secondo l'opzione prezzo-valore.

    La regola prezzo-valore vale solo fuori campo IVA e solo se la si chiede in atto;
    senza rendita catastale nota si ripiega sul prezzo, che è il caso peggiore.
    """
    if not acquirente.prezzo_valore or immobile.rendita_catastale <= 0:
        return immobile.prezzo
    return valore_catastale(immobile.rendita_catastale, agevolazione_applicabile(immobile, acquirente))


@dataclass
class ImposteAcquisto:
    """Esito del calcolo delle imposte dovute al rogito."""

    imponibile: float
    iva: float
    registro: float
    ipotecaria: float
    catastale: float
    regime: str

    @property
    def totale(self) -> float:
        return self.iva + self.registro + self.ipotecaria + self.catastale


def aliquota_trasferimento(immobile: Immobile, acquirente: Acquirente) -> float:
    """Aliquota proporzionale dovuta al rogito: IVA se vende un'impresa, registro altrimenti.

    Sta in una funzione sola perché la usano in due, il calcolo delle imposte e la
    soluzione chiusa del prezzo massimo, e due copie di questa scelta divergerebbero
    proprio sul numero che decide quanto offrire.
    """
    t = P.IMPOSTE_TRASFERIMENTO
    prima_casa = agevolazione_applicabile(immobile, acquirente)
    if not immobile.venditore_impresa:
        return t.registro_prima_casa if prima_casa else t.registro_ordinario
    if prima_casa:
        return t.iva_prima_casa
    if immobile.categoria in t.categorie_escluse_prima_casa:
        return t.iva_lusso
    return t.iva_ordinaria


def imposte_acquisto(immobile: Immobile, acquirente: Acquirente) -> ImposteAcquisto:
    """Imposte dovute al rogito nei quattro casi rilevanti.

    I casi sono la combinazione fra venditore, privato o impresa con IVA, e
    agevolazione, prima casa o ordinaria. Le categorie A/1, A/8 e A/9 sono escluse
    dall'agevolazione per definizione, e in regime IVA scontano il 22%.
    """
    t = P.IMPOSTE_TRASFERIMENTO
    aliquota = aliquota_trasferimento(immobile, acquirente)

    if immobile.venditore_impresa:
        # In regime IVA la base è sempre il prezzo pattuito: il prezzo-valore non
        # si applica, perché è una regola dell'imposta di registro.
        return ImposteAcquisto(
            imponibile=immobile.prezzo,
            iva=immobile.prezzo * aliquota,
            registro=t.registro_fisso_da_impresa,
            ipotecaria=t.ipotecaria_da_impresa,
            catastale=t.catastale_da_impresa,
            regime=f"impresa con IVA {aliquota:.0%}",
        )

    imponibile = base_imponibile_registro(immobile, acquirente)
    registro = max(imponibile * aliquota, t.registro_minimo)
    return ImposteAcquisto(
        imponibile=imponibile,
        iva=0.0,
        registro=registro,
        ipotecaria=t.ipotecaria_da_privato,
        catastale=t.catastale_da_privato,
        regime=f"privato, registro {aliquota:.0%}"
        + (" su valore catastale" if imponibile != immobile.prezzo else " su prezzo"),
    )


def provvigione_agenzia(prezzo: float, aliquota: float = P.COSTI.provvigione_agenzia_tipica) -> float:
    """Provvigione di mediazione, IVA inclusa."""
    return prezzo * aliquota * (1 + P.COSTI.iva_su_provvigione)


def imposta_sostitutiva_mutuo(importo: float, prima_casa: bool) -> float:
    """Imposta sostitutiva sul finanziamento, trattenuta dalla banca sull'erogato."""
    m = P.MUTUO
    aliquota = m.imposta_sostitutiva_prima_casa if prima_casa else m.imposta_sostitutiva_ordinaria
    return importo * aliquota


@dataclass
class CostoOperazione:
    """Fabbisogno di cassa complessivo per portare a termine l'acquisto."""

    prezzo: float
    imposte: ImposteAcquisto
    provvigione: float
    notaio_compravendita: float
    notaio_mutuo: float
    sostitutiva_mutuo: float
    istruttoria: float
    perizia: float
    altri_costi: float
    mutuo: float

    @property
    def costi_accessori(self) -> float:
        return (
            self.imposte.totale
            + self.provvigione
            + self.notaio_compravendita
            + self.notaio_mutuo
            + self.sostitutiva_mutuo
            + self.istruttoria
            + self.perizia
            + self.altri_costi
        )

    @property
    def costo_totale(self) -> float:
        """Prezzo più tutti i costi: è il denominatore corretto dei rendimenti."""
        return self.prezzo + self.costi_accessori

    @property
    def esborso_iniziale(self) -> float:
        """Cassa che serve davvero al netto della parte finanziata dalla banca."""
        return self.costo_totale - self.mutuo

    @property
    def incidenza_costi(self) -> float:
        return self.costi_accessori / self.prezzo if self.prezzo else 0.0


def costo_operazione(
    immobile: Immobile,
    acquirente: Acquirente,
    finanziamento: Finanziamento,
    provvigione_pct: float = P.COSTI.provvigione_agenzia_tipica,
    notaio_compravendita: float = 2_000.0,
    altri_costi: float = 0.0,
) -> CostoOperazione:
    """Somma prezzo, imposte e costi accessori dell'operazione."""
    imposte = imposte_acquisto(immobile, acquirente)
    prima_casa = agevolazione_applicabile(immobile, acquirente)
    ha_mutuo = finanziamento.importo > 0
    return CostoOperazione(
        prezzo=immobile.prezzo,
        imposte=imposte,
        provvigione=provvigione_agenzia(immobile.prezzo, provvigione_pct),
        notaio_compravendita=notaio_compravendita,
        notaio_mutuo=finanziamento.notaio_atto_mutuo if ha_mutuo else 0.0,
        sostitutiva_mutuo=imposta_sostitutiva_mutuo(finanziamento.importo, prima_casa) if ha_mutuo else 0.0,
        istruttoria=finanziamento.istruttoria if ha_mutuo else 0.0,
        perizia=finanziamento.perizia if ha_mutuo else 0.0,
        altri_costi=altri_costi,
        mutuo=finanziamento.importo,
    )


# ---------------------------------------------------------------------------
# Mutuo: ammortamento alla francese
# ---------------------------------------------------------------------------

def rata_francese(importo: float, tasso_annuo: float, durata_anni: int, rate_per_anno: int = 12) -> float:
    """Rata costante dell'ammortamento alla francese.

    Con tasso nullo la rata è la semplice divisione del capitale per il numero di
    rate; il caso va isolato perché la formula generale divide per zero.
    """
    n = durata_anni * rate_per_anno
    if n <= 0:
        return 0.0
    i = tasso_annuo / rate_per_anno
    if i == 0:
        return importo / n
    return importo * i / (1 - (1 + i) ** (-n))


@dataclass
class RataAmmortamento:
    numero: int
    anno: int
    quota_interessi: float
    quota_capitale: float
    rata: float
    debito_residuo: float


def piano_ammortamento(
    importo: float, tasso_annuo: float, durata_anni: int, rate_per_anno: int = 12
) -> list[RataAmmortamento]:
    """Piano di ammortamento alla francese, rata per rata."""
    piano: list[RataAmmortamento] = []
    if importo <= 0 or durata_anni <= 0:
        return piano
    rata = rata_francese(importo, tasso_annuo, durata_anni, rate_per_anno)
    i = tasso_annuo / rate_per_anno
    residuo = importo
    for k in range(1, durata_anni * rate_per_anno + 1):
        interessi = residuo * i
        capitale = rata - interessi
        residuo = max(residuo - capitale, 0.0)
        piano.append(
            RataAmmortamento(
                numero=k,
                anno=(k - 1) // rate_per_anno + 1,
                quota_interessi=interessi,
                quota_capitale=capitale,
                rata=rata,
                debito_residuo=residuo,
            )
        )
    return piano


def interessi_per_anno(piano: Sequence[RataAmmortamento]) -> dict[int, float]:
    """Interessi passivi aggregati per anno di ammortamento."""
    somme: dict[int, float] = {}
    for r in piano:
        somme[r.anno] = somme.get(r.anno, 0.0) + r.quota_interessi
    return somme


def detrazione_interessi(interessi_anno: float, quota: float = 1.0, abitazione_principale: bool = True) -> float:
    """Detrazione IRPEF del 19% sugli interessi, entro il massimale di 4.000 euro.

    Il massimale è riferito all'immobile e va ripartito fra i cointestatari del
    mutuo: con due intestatari al cinquanta per cento ciascuno detrae il 19% su
    2.000 euro, non su 4.000. La detrazione spetta solo se l'immobile è adibito ad
    abitazione principale, quindi non spetta sull'immobile comprato per affittarlo.
    """
    if not abitazione_principale:
        return 0.0
    m = P.MUTUO
    massimale = m.detrazione_interessi_massimale * quota
    return min(interessi_anno, massimale) * m.detrazione_interessi_aliquota


def taeg_approssimato(
    importo: float, tasso_annuo: float, durata_anni: int, costi_iniziali: float, costi_annui: float
) -> float:
    """TAEG stimato, come tasso che azzera il valore attuale dei flussi.

    È un'approssimazione dichiarata: il TAEG di legge segue la convenzione della
    Banca d'Italia sull'inclusione delle singole voci, qui si includono i costi
    iniziali e un costo annuo ricorrente ripartito sulle rate.
    """
    n = durata_anni * 12
    if n <= 0 or importo <= 0:
        return 0.0
    rata = rata_francese(importo, tasso_annuo, durata_anni)
    rata_effettiva = rata + costi_annui / 12
    netto_erogato = importo - costi_iniziali
    flussi = [-netto_erogato] + [rata_effettiva] * n
    return tir(flussi) * 12


# ---------------------------------------------------------------------------
# Locazione: canoni e tassazione
# ---------------------------------------------------------------------------

def aliquota_regime(regime: str) -> float:
    """Aliquota di cedolare secca associata al regime, zero per l'IRPEF ordinaria."""
    l = P.LOCAZIONE
    return {
        "cedolare_libero": l.cedolare_libero,
        "cedolare_concordato": l.cedolare_concordato,
        "breve_prima_unita": l.cedolare_breve_prima_unita,
        "breve_altre_unita": l.cedolare_breve_altre_unita,
        "irpef_ordinario": 0.0,
        "irpef_concordato": 0.0,
    }[regime]


def irpef_lorda(imponibile: float) -> float:
    """IRPEF lorda sugli scaglioni 2026."""
    dovuta = 0.0
    precedente = 0.0
    for soglia, aliquota in P.IRPEF.scaglioni:
        if imponibile <= precedente:
            break
        quota = min(imponibile, soglia) - precedente
        dovuta += quota * aliquota
        precedente = soglia
    return dovuta


def imposta_sul_canone(canone_annuo: float, regime: str, reddito_altro: float = 0.0) -> float:
    """Imposta sul reddito da locazione secondo il regime scelto.

    In cedolare secca l'imposta è proporzionale e sostituisce IRPEF, addizionali,
    registro e bollo. In regime ordinario il canone concorre al reddito complessivo
    con l'abbattimento forfettario, e l'imposta è la differenza fra l'IRPEF con e
    senza il canone, così da catturare l'aliquota marginale effettiva.
    """
    l = P.LOCAZIONE
    if regime.startswith("cedolare") or regime.startswith("breve"):
        return canone_annuo * aliquota_regime(regime)

    abbattimento = (
        l.abbattimento_forfettario_concordato
        if regime == "irpef_concordato"
        else l.abbattimento_forfettario_ordinario
    )
    imponibile_canone = canone_annuo * (1 - abbattimento)
    marginale = irpef_lorda(reddito_altro + imponibile_canone) - irpef_lorda(reddito_altro)
    addizionali = imponibile_canone * (
        P.IRPEF.addizionale_regionale_tipica + P.IRPEF.addizionale_comunale_tipica
    )
    registro = max(canone_annuo * l.registro_annuo, l.registro_minimo)
    if regime == "irpef_concordato":
        registro = max(
            canone_annuo * (1 - l.riduzione_base_registro_concordato) * l.registro_annuo,
            l.registro_minimo,
        )
    # L'imposta di registro è dovuta per metà da ciascuna parte, salvo patto.
    return marginale + addizionali + registro / 2


def moltiplicatore_imu(categoria: str) -> int:
    """Il moltiplicatore della rendita per l'IMU, che dipende dalla categoria catastale."""
    if categoria == "A/10":
        return P.IMU.moltiplicatore_a10_d5
    if categoria == "C/1":
        return P.IMU.moltiplicatore_c1
    if categoria.startswith("B/") or categoria in ("C/3", "C/4", "C/5"):
        return P.IMU.moltiplicatore_gruppo_b
    return P.IMU.moltiplicatore_gruppo_a


def imu_annua(
    rendita: float,
    aliquota: float = P.IMU.aliquota_base,
    categoria: str = "A/2",
    abitazione_principale: bool = False,
    canone_concordato: bool = False,
    comodato: bool = False,
) -> float:
    """IMU dovuta sull'immobile.

    L'abitazione principale non di lusso è esente. Le riduzioni per canone
    concordato e per comodato si applicano all'imposta e alla base rispettivamente,
    secondo la disciplina vigente.
    """
    di_lusso = categoria in IMPOSTE_LUSSO
    if abitazione_principale and not di_lusso:
        return 0.0
    base = rendita * P.IMU.rivalutazione_rendita * moltiplicatore_imu(categoria)
    if comodato:
        base *= P.IMU.riduzione_comodato
    imposta = base * aliquota
    if abitazione_principale and di_lusso:
        imposta = max(base * P.IMU.aliquota_abitazione_principale_lusso - P.IMU.detrazione_abitazione_principale, 0.0)
    elif canone_concordato:
        imposta *= P.IMU.riduzione_canone_concordato
    return imposta


@dataclass
class ContoEconomico:
    """Conto economico annuo dell'immobile messo a reddito."""

    canone_potenziale: float
    perdita_sfitto: float
    perdita_morosita: float
    condominio: float
    manutenzione: float
    assicurazione: float
    imu: float
    gestione: float
    imposta: float
    ristrutturazione: float = 0.0
    """Accantonamento annuo per la ristrutturazione di fine ciclo. Vedi ADR-005:
    è un costo ricorrente, non un evento futuro da tenere fuori dal rendimento."""

    @property
    def canone_effettivo(self) -> float:
        return self.canone_potenziale - self.perdita_sfitto - self.perdita_morosita

    @property
    def costi_operativi(self) -> float:
        return (
            self.condominio + self.manutenzione + self.assicurazione
            + self.imu + self.gestione + self.ristrutturazione
        )

    @property
    def noi(self) -> float:
        """Net operating income, prima delle imposte sul reddito e del mutuo."""
        return self.canone_effettivo - self.costi_operativi

    @property
    def utile_netto(self) -> float:
        return self.noi - self.imposta


def conto_economico(immobile: Immobile, gestione: Gestione, reddito_altro: float = 0.0) -> ContoEconomico:
    """Costruisce il conto economico annuo a partire dalle assunzioni di gestione."""
    breve = gestione.regime.startswith("breve")
    if breve:
        potenziale = gestione.ricavi_lordi_brevi_annui
        sfitto = 0.0
        morosita = 0.0
        gestione_costo = potenziale * (gestione.gestione_su_canone + gestione.costi_variabili_brevi)
    else:
        potenziale = gestione.canone_mensile * 12
        sfitto = gestione.canone_mensile * gestione.mesi_sfitto_annui
        morosita = (potenziale - sfitto) * gestione.morosita
        gestione_costo = (potenziale - sfitto - morosita) * gestione.gestione_su_canone

    effettivo = potenziale - sfitto - morosita
    concordato = "concordato" in gestione.regime
    # Sulla breve non c'è un inquilino su cui ripartire gli oneri accessori, come nel foglio.
    quota_condominio = 1.0 if breve else gestione.quota_condominio_a_carico_proprietario
    return ContoEconomico(
        canone_potenziale=potenziale,
        perdita_sfitto=sfitto,
        perdita_morosita=morosita,
        condominio=gestione.condominio_annuo * quota_condominio,
        manutenzione=immobile.prezzo * gestione.manutenzione_su_valore,
        assicurazione=gestione.assicurazione_annua,
        imu=imu_annua(
            immobile.rendita_catastale,
            gestione.aliquota_imu,
            immobile.categoria,
            abitazione_principale=False,
            canone_concordato=concordato,
        ),
        gestione=gestione_costo,
        imposta=imposta_sul_canone(effettivo, gestione.regime, reddito_altro),
        ristrutturazione=immobile.prezzo * P.COSTI.ristrutturazione_su_valore / P.COSTI.anni_fra_ristrutturazioni,
    )


# ---------------------------------------------------------------------------
# Metriche di rendimento
# ---------------------------------------------------------------------------

def _valore_attuale(flussi: Sequence[float], tasso: float) -> float:
    """Somma dei flussi attualizzati, con il termine che sfonda la precisione trattato.

    L'aritmetica è la stessa della somma diretta, termine per termine e nello stesso
    ordine, quindi sui tassi ordinari il risultato è identico all'ultimo bit. Cambia
    un caso solo, ed è quello che serviva: quando il tasso si avvicina a meno uno il
    fattore di sconto `(1+tasso)**k` scende sotto il minimo rappresentabile e diventa
    zero esatto, e la divisione solleva un errore invece di restituire un numero
    grande. Accade dal termine ottantunesimo circa in giù con il tasso più basso
    dell'intervallo di bisezione, quindi su qualunque piano mensile dai sette anni in
    su, ed è il difetto che ha fatto fallire il generatore dei vettori di riscontro:
    `taeg_approssimato` su un mutuo venticinquennale non arrivava a un risultato.

    Il valore matematicamente corretto in quel punto è un infinito, non uno zero, e il
    segno è quello del flusso che lo produce: attualizzare un incasso a un tasso che
    tende a meno uno lo fa esplodere. Restituire l'infinito con il segno giusto è
    quindi corretto e basta alla bisezione, che di quel capo dell'intervallo usa solo
    il segno. L'assunzione dichiarata è che i flussi oltre quella soglia abbiano segno
    omogeneo, vera per costruzione su un piano di ammortamento e su una serie di canoni.
    """
    totale = 0.0
    for k, f in enumerate(flussi):
        try:
            fattore = (1 + tasso) ** k
        except OverflowError:
            # Fattore oltre il massimo rappresentabile: il flusso attualizzato e'
            # indistinguibile da zero e il termine non contribuisce. Accade all'estremo
            # alto dell'intervallo di bisezione, dieci, dal termine trecentesimo in su.
            continue
        if fattore == 0.0:
            if f == 0.0:
                continue
            return float("inf") if f > 0 else float("-inf")
        totale += f / fattore
    return totale


def tir(flussi: Sequence[float], tolleranza: float = 1e-7, iterazioni: int = 200) -> float:
    """Tasso interno di rendimento, per bisezione su un intervallo ampio.

    La bisezione è preferita a Newton perché non diverge sui flussi immobiliari,
    dove il primo termine è un esborso grande e i successivi sono piccoli e di segno
    costante. Restituisce zero se non esiste un cambio di segno nell'intervallo.
    """
    def van(tasso: float) -> float:
        return _valore_attuale(flussi, tasso)

    basso, alto = -0.9999, 10.0
    v_basso, v_alto = van(basso), van(alto)
    if v_basso * v_alto > 0:
        return 0.0
    for _ in range(iterazioni):
        medio = (basso + alto) / 2
        v_medio = van(medio)
        if abs(v_medio) < tolleranza:
            return medio
        if v_basso * v_medio < 0:
            alto, v_alto = medio, v_medio
        else:
            basso, v_basso = medio, v_medio
    return (basso + alto) / 2


def van(flussi: Sequence[float], tasso: float) -> float:
    """Valore attuale netto della serie di flussi al tasso indicato."""
    return _valore_attuale(flussi, tasso)


@dataclass
class Metriche:
    """Indicatori sintetici dell'investimento."""

    rendimento_lordo: float
    rendimento_netto: float
    cap_rate: float
    cash_on_cash: float
    dscr: float
    cash_flow_annuo: float
    payback_anni: float


def metriche(
    costo: CostoOperazione,
    conto: ContoEconomico,
    rata_annua: float,
) -> Metriche:
    """Indicatori calcolati sul costo totale, non sul solo prezzo.

    La distinzione è sostanziale: usare il prezzo come denominatore gonfia il
    rendimento del dieci-quindici per cento, perché ignora imposte, notaio e
    provvigione, che sono capitale immobilizzato a tutti gli effetti.
    """
    cash_flow = conto.utile_netto - rata_annua
    return Metriche(
        rendimento_lordo=conto.canone_potenziale / costo.prezzo if costo.prezzo else 0.0,
        rendimento_netto=conto.utile_netto / costo.costo_totale if costo.costo_totale else 0.0,
        cap_rate=conto.noi / costo.costo_totale if costo.costo_totale else 0.0,
        cash_on_cash=cash_flow / costo.esborso_iniziale if costo.esborso_iniziale else 0.0,
        dscr=conto.noi / rata_annua if rata_annua else float("inf"),
        cash_flow_annuo=cash_flow,
        payback_anni=costo.esborso_iniziale / cash_flow if cash_flow > 0 else float("inf"),
    )


# ---------------------------------------------------------------------------
# Effetto dell'inflazione: dal rendimento nominale a quello reale
# ---------------------------------------------------------------------------

def tasso_reale(tasso_nominale: float, inflazione: float) -> float:
    """Tasso reale esatto, per l'equazione di Fisher: (1+r)/(1+i)-1.

    La forma che si vede scritta quasi sempre è la sottrazione, cioè r meno i,
    e non è la definizione: è la sua approssimazione al primo ordine. Le due
    coincidono solo nel limite di tassi piccoli, perché la differenza fra loro
    vale i*(1+r_reale)/(1+i) circa, quindi cresce col prodotto dei due tassi.

    Sui numeri di questo dominio la differenza non è trascurabile come sembra.
    Con un rendimento nominale del cinque per cento e un'inflazione del due, la
    sottrazione da' il tre per cento e la formula esatta il 2,94: sei centesimi
    di punto, cioè il due per cento del rendimento reale stesso. Su venticinque
    anni di capitalizzazione quella differenza si compone e sposta il montante
    finale di alcuni punti percentuali. Il modello usa quindi sempre la forma
    esatta, e mostra accanto l'errore che si commetterebbe con l'altra, perché
    la sottrazione resta utile per il conto a mente e va saputa per quello che è.

    La ragione per cui la forma esatta è quella giusta si vede scrivendo cosa
    significa un rendimento reale: è il rapporto fra il potere d'acquisto finale
    e quello iniziale. Un euro investito diventa (1+r) euro nominali, che al
    livello dei prezzi finale comprano (1+r)/(1+i) volte quello che comprava un
    euro all'inizio. Il rendimento reale è quel rapporto meno uno, per
    definizione e non per approssimazione.
    """
    if inflazione <= -1:
        raise ValueError("inflazione non ammissibile: renderebbe nullo il livello dei prezzi")
    return (1 + tasso_nominale) / (1 + inflazione) - 1


def deflaziona(valore_nominale: float, inflazione: float, anni: float) -> float:
    """Riporta un importo futuro al potere d'acquisto di oggi.

    È l'operazione che distingue un patrimonio finale da un patrimonio finale
    utilizzabile. Duecentomila euro fra venticinque anni con un'inflazione del
    due per cento comprano quello che oggi comprano circa centoventiduemila: la
    differenza non è una perdita contabile, è potere d'acquisto che non c'è.
    """
    return valore_nominale / (1 + inflazione) ** anni


def fattore_rendita_crescente(crescita: float, sconto: float, anni: int) -> float:
    """Valore attuale di una rendita unitaria che cresce a tasso costante.

    La rendita paga 1 al primo anno, (1+g) al secondo, (1+g)^(n-1) all'ultimo, e
    ogni pagamento si attualizza al tasso s. La somma vale

        F = somma per k da 1 a n di (1+g)^(k-1) / (1+s)^k

    ed è una serie geometrica di ragione q = (1+g)/(1+s), che si chiude in

        F = q * (1 - q^n) / ((1+g) * (1 - q))

    La forma chiusa esiste per una ragione pratica e non estetica: la stessa
    grandezza serve dentro il workbook, dove una somma su n termini con n
    variabile richiederebbe una formula matriciale oppure una colonna di
    appoggio, e nessuna delle due è ispezionabile come una cella singola. Il
    workbook usa quindi la forma chiusa, questo modulo tiene anche la somma
    esplicita in `effetto_inflazione`, e un test verifica che coincidano: è la
    doppia implementazione applicata a una formula invece che a un modello.

    Il caso q uguale a uno, cioè crescita pari al tasso di sconto, annulla il
    denominatore e va trattato a parte: allora ogni termine vale 1/(1+g) e la
    somma è n/(1+g). Non è un caso di scuola, perché assumere una crescita del
    canone pari al tasso di sconto reale è un'ipotesi che qualcuno fa davvero.
    """
    if sconto <= -1 or crescita <= -1:
        raise ValueError("tassi non ammissibili")
    q = (1 + crescita) / (1 + sconto)
    if abs(q - 1) < 1e-12:
        return anni / (1 + crescita)
    return q * (1 - q ** anni) / ((1 + crescita) * (1 - q))


@dataclass
class EffettoInflazione:
    """Che cosa fa l'inflazione a questa operazione, voce per voce.

    Il risultato interessante è che l'inflazione non agisce nella stessa
    direzione su tutte le componenti, e in un acquisto a leva le direzioni si
    compensano solo in parte. Il debito è nominale, quindi l'inflazione lo
    erode a favore di chi lo ha contratto; la rata di un mutuo a tasso fisso è
    nominale, quindi si alleggerisce in termini reali anno dopo anno; il canone
    è indicizzabile solo in parte e solo in alcuni regimi, quindi perde terreno;
    l'immobile si rivaluta nominalmente, e in termini reali solo se la
    rivalutazione supera l'inflazione, cosa che nel mercato residenziale italiano
    degli ultimi vent'anni non è accaduta.
    """

    inflazione: float
    rendimento_netto_nominale: float
    rendimento_netto_reale: float
    errore_approssimazione: float
    """Quanto sbaglia la sottrazione r meno i rispetto alla formula esatta."""
    erosione_reale_canone: float
    """Variazione reale annua del canone: negativa se l'indicizzazione non copre l'inflazione."""
    rivalutazione_reale_immobile: float
    tir_nominale: float
    tir_reale: float
    valore_finale_nominale: float
    valore_finale_reale: float
    debito_residuo_nominale: float
    debito_residuo_reale: float
    sconto_inflazione_sul_debito: float
    """Quanto vale, in euro di oggi, l'erosione del debito operata dall'inflazione."""
    rata_annua_reale_a_fine_orizzonte: float
    canone_perso_per_mancata_indicizzazione: float
    """Valore attuale del canone a cui si rinuncia non indicizzando, sull'orizzonte."""


def effetto_inflazione(
    inflazione: float,
    rendimento_netto_nominale: float,
    tir_nominale: float,
    prezzo: float,
    rivalutazione_immobile: float,
    debito_residuo_nominale: float,
    rata_annua: float,
    canone_annuo: float,
    indicizzazione_canone: float,
    orizzonte_anni: int,
    tasso_sconto: float,
) -> EffettoInflazione:
    """Scompone l'effetto dell'inflazione sulle grandezze dell'operazione.

    Sull'ultima voce vale una nota, perché quantifica una scelta fiscale che di
    solito si fa guardando solo l'aliquota. La cedolare secca sostituisce
    l'IRPEF sul canone con un'aliquota fissa, ed è quasi sempre conveniente sul
    breve; in cambio, per l'articolo 3 comma 11 del d.lgs. 23/2011, chi la opta
    rinuncia per la durata dell'opzione all'aggiornamento ISTAT del canone. Su un
    contratto quattro più quattro con un'inflazione del due per cento, la
    rinuncia costa un canone che a fine periodo vale in termini reali il quindici
    per cento in meno, e su un orizzonte di venticinque anni la somma attualizzata
    di quel mancato aggiornamento è confrontabile con il risparmio d'imposta che
    l'aveva motivata. Il modello calcola l'una e l'altra grandezza e lascia il
    confronto a chi decide, perché dipende dall'aliquota marginale personale.
    """
    reale = tasso_reale(rendimento_netto_nominale, inflazione)
    valore_finale = prezzo * (1 + rivalutazione_immobile) ** orizzonte_anni
    debito_reale = deflaziona(debito_residuo_nominale, inflazione, orizzonte_anni)

    # Il canone perso: differenza fra un canone indicizzato all'inflazione piena
    # e quello indicizzato come dichiarato, attualizzata al tasso di sconto.
    perso = 0.0
    for anno in range(1, orizzonte_anni + 1):
        pieno = canone_annuo * (1 + inflazione) ** (anno - 1)
        effettivo = canone_annuo * (1 + indicizzazione_canone) ** (anno - 1)
        perso += (pieno - effettivo) / (1 + tasso_sconto) ** anno

    return EffettoInflazione(
        inflazione=inflazione,
        rendimento_netto_nominale=rendimento_netto_nominale,
        rendimento_netto_reale=reale,
        errore_approssimazione=(rendimento_netto_nominale - inflazione) - reale,
        erosione_reale_canone=tasso_reale(indicizzazione_canone, inflazione),
        rivalutazione_reale_immobile=tasso_reale(rivalutazione_immobile, inflazione),
        tir_nominale=tir_nominale,
        tir_reale=tasso_reale(tir_nominale, inflazione),
        valore_finale_nominale=valore_finale,
        valore_finale_reale=deflaziona(valore_finale, inflazione, orizzonte_anni),
        debito_residuo_nominale=debito_residuo_nominale,
        debito_residuo_reale=debito_reale,
        sconto_inflazione_sul_debito=debito_residuo_nominale - debito_reale,
        rata_annua_reale_a_fine_orizzonte=deflaziona(rata_annua, inflazione, orizzonte_anni),
        canone_perso_per_mancata_indicizzazione=perso,
    )


def plusvalenza_su_rivendita(
    prezzo_vendita: float,
    costo_acquisto: float,
    anni_possesso: float,
    abitazione_principale: bool = False,
    superbonus: bool = False,
) -> tuple[float, float]:
    """Plusvalenza e imposta sostitutiva dovuta in caso di rivendita.

    Restituisce la coppia plusvalenza lorda e imposta. L'imponibilita' decade oltre
    i cinque anni, o oltre i dieci per gli immobili con superbonus, e non scatta se
    l'immobile è stato abitazione principale per la maggior parte del periodo.
    """
    p = P.PLUSVALENZA
    plus = max(prezzo_vendita - costo_acquisto, 0.0)
    soglia = p.anni_imponibilita_superbonus if superbonus else p.anni_imponibilita_ordinaria
    if anni_possesso >= soglia or abitazione_principale:
        return plus, 0.0
    return plus, plus * p.imposta_sostitutiva


# ---------------------------------------------------------------------------
# L'operazione intera, e la sua valutazione in un colpo solo
# ---------------------------------------------------------------------------

REGIMI = (
    "cedolare_libero",
    "cedolare_concordato",
    "irpef_ordinario",
    "irpef_concordato",
    "breve_prima_unita",
    "breve_altre_unita",
)
"""I regimi di locazione che `aliquota_regime` riconosce, nell'ordine in cui si presentano."""

ORIZZONTE_MASSIMO_ANNI = 40
"""Il tetto del foglio Cash flow, che è anche quello delle durate di mutuo modellate."""


@dataclass
class CostiTrattativa:
    """Le tre voci di costo che discendono da una trattativa e non da una norma.

    I valori predefiniti sono quelli degli argomenti di `costo_operazione`, e un test
    verifica che coincidano.
    """

    provvigione_aliquota: float = P.COSTI.provvigione_agenzia_tipica
    notaio_compravendita: float = 2_000.0
    altri_costi: float = 0.0


@dataclass
class Operazione:
    """Tutto ciò che descrive l'acquisto da valutare, meno le ipotesi sul futuro."""

    immobile: Immobile
    acquirente: Acquirente
    finanziamento: Finanziamento
    gestione: Gestione
    costi: CostiTrattativa = field(default_factory=CostiTrattativa)


@dataclass(frozen=True)
class IpotesiAnalisi:
    """Le ipotesi sul futuro, che valgono per la proiezione, gli scenari e la decisione.

    I predefiniti sono quelli del workbook dove il valore è una convenzione, e zero dove il
    numero del workbook è soltanto l'esempio precaricato: per ADR-019 un dato che manca si
    azzera e si dichiara, non si eredita dall'esempio.
    """

    orizzonte_anni: int = 25
    rivalutazione_immobile: float = 0.02
    inflazione: float = P.FINANZA.inflazione_attesa
    indicizzazione_canone: float = 0.0
    """Zero perché la cedolare secca esclude l'aggiornamento ISTAT del canone."""
    canone_alternativo_mensile: float = 0.0
    """Quanto si pagherebbe restando in affitto. Zero significa non dichiarato."""
    canone_concordato_mensile: float = 0.0
    """Il canone nell'altra forma contrattuale. Zero significa non dichiarato."""
    reddito_altro: float = Acquirente.reddito_imponibile_irpef
    rendimento_obiettivo: float = 0.04
    costi_vendita: float = 0.03
    rendimento_portafoglio: float = P.FINANZA.rendimento_portafoglio_lordo
    tasso_sconto: float = P.FINANZA.tasso_sconto_reale
    abitazione_principale: bool = False
    """Vero se ci si va a vivere: abilita la detrazione degli interessi, e nel confronto con
    l'affitto toglie l'IMU salvo che sulle categorie di lusso."""


@dataclass
class Valutazione:
    """Costo, conto economico, rata e indicatori della stessa operazione."""

    costo: CostoOperazione
    conto: ContoEconomico
    rata_mensile: float
    rata_annua: float
    metriche: Metriche


def valuta_operazione(operazione: Operazione, analisi: IpotesiAnalisi | None = None) -> Valutazione:
    """Valuta l'operazione dichiarata, comprese le voci di trattativa.

    È la base comune delle funzioni che seguono: ciascuna cambia un ingresso e la richiama,
    invece di correggere il risultato con una proporzione. Costa qualche moltiplicazione in
    più e toglie di mezzo l'approssimazione che ADR-016 ha isolato.
    """
    analisi = analisi or IpotesiAnalisi()
    f = operazione.finanziamento
    costo = costo_operazione(
        operazione.immobile,
        operazione.acquirente,
        f,
        operazione.costi.provvigione_aliquota,
        operazione.costi.notaio_compravendita,
        operazione.costi.altri_costi,
    )
    conto = conto_economico(operazione.immobile, operazione.gestione, analisi.reddito_altro)
    rata_mensile = rata_francese(f.importo, f.tasso_annuo, f.durata_anni)
    rata_annua = rata_mensile * 12
    return Valutazione(
        costo=costo,
        conto=conto,
        rata_mensile=rata_mensile,
        rata_annua=rata_annua,
        metriche=metriche(costo, conto, rata_annua),
    )


def _a_prezzo(operazione: Operazione, prezzo: float) -> Operazione:
    return replace(operazione, immobile=replace(operazione.immobile, prezzo=prezzo))


def debito_dopo_anni(piano: Sequence[RataAmmortamento], importo: float, anni: int) -> float:
    """Debito che resta dopo un numero intero di anni di rate.

    Un piano vuoto con un importo positivo è un mutuo senza durata: il debito resta tutto,
    perché nessuna rata lo ha rimborsato.
    """
    rate_pagate = min(anni * 12, len(piano))
    return piano[rate_pagate - 1].debito_residuo if rate_pagate > 0 else importo


# ---------------------------------------------------------------------------
# Simulatore del mutuo, mese per mese
# ---------------------------------------------------------------------------

MESI_MASSIMI_SIMULAZIONE = 480
"""Quarant'anni di rate, cioè le righe della tabella del foglio Simulatore mutuo."""

GRADINI_MASSIMI = 6
DEBITO_ESTINTO = 0.005
"""Mezzo centesimo: sotto questa soglia ciò che resta è arrotondamento e non debito."""

CONVERSIONI_TASSO = ("banca", "composta")
EFFETTI_RIMBORSO = ("riduci_durata", "riduci_rata")


@dataclass(frozen=True)
class Gradino:
    """Da quale mese vale quale variazione, misurata sul tasso di partenza e non sul precedente."""

    dal_mese: int
    variazione: float


@dataclass(frozen=True)
class IpotesiSimulatore:
    """Percorso del tasso, rimborsi volontari e surroga da simulare su un mutuo."""

    conversione: str = "banca"
    """banca divide il tasso annuo per dodici, composta usa il tasso equivalente."""
    effetto: str = "riduci_durata"
    versamento_mensile: float = 0.0
    versamento_unico: float = 0.0
    mese_versamento_unico: int = 37
    gradini: tuple[Gradino, ...] = ()
    surroga_mese: int = 25
    surroga_tasso_annuo: float | None = None
    """Assente finché non lo si dichiara: un'offerta inventata sarebbe un risparmio inventato."""
    surroga_mesi: int = 0
    """Durata del nuovo mutuo. Zero significa i mesi che restano al vecchio."""
    surroga_costi: float = 0.0
    """Zero perché la portabilità è gratuita per il mutuatario, salvo spese scelte da lui."""


@dataclass(frozen=True)
class RataSimulata:
    mese: int
    anno: int
    tasso_annuo: float
    debito_iniziale: float
    interessi: float
    """Interessi maturati nel mese, anche quando la rata non basta a coprirli."""
    rata: float
    versamento_extra: float
    pagato: float
    quota_capitale: float
    """Negativa quando la rata non copre gli interessi e il debito cresce."""
    debito_residuo: float


@dataclass(frozen=True)
class EsitoSimulazione:
    rate: list[RataSimulata]
    rata_iniziale: float
    rata_massima: float
    """Solo la rata dovuta: è il numero da confrontare con il reddito."""
    massimo_esborso: float
    interessi_totali: float
    interessi_piano_base: float
    interessi_risparmiati: float
    totale_pagato: float
    mesi_effettivi: int
    mesi_risparmiati: int
    debito_finale: float
    si_chiude: bool
    """Falso se il debito non si estingue entro i mesi modellati: i totali sono troncati."""


def tasso_mensile(tasso_annuo: float, conversione: str = "banca") -> float:
    """Tasso del mese secondo la convenzione dei contratti o quella finanziariamente esatta."""
    if conversione == "composta":
        return (1 + tasso_annuo) ** (1 / 12) - 1
    return tasso_annuo / 12


def _rata_in_mesi(debito: float, i: float, mesi: int) -> float:
    if mesi <= 0:
        return 0.0
    if i == 0:
        return debito / mesi
    return debito * i / (1 - (1 + i) ** (-mesi))


def tasso_del_mese(tasso_annuo: float, gradini: Sequence[Gradino], mese: int) -> float:
    """Tasso di partenza più l'ultimo gradino raggiunto, nell'ordine in cui sono scritti.

    Vale la posizione e non il mese più alto, come nella catena di confronti del foglio. Il
    tasso si ferma a zero, che il foglio non fa: un mutuo non paga chi lo ha contratto, ed è
    la stessa convenzione di `rischio.scenario`.
    """
    variazione = 0.0
    for g in gradini:
        if mese >= g.dal_mese:
            variazione = g.variazione
    return max(tasso_annuo + variazione, 0.0)


def simula_mutuo(
    importo: float, tasso_annuo: float, mesi: int, ipotesi: IpotesiSimulatore | None = None
) -> EsitoSimulazione:
    """Piano mese per mese con percorso del tasso e rimborsi volontari.

    Riduci durata tiene ferma la rata di partenza e sposta la scadenza; riduci rata tiene
    ferma la scadenza e ricalcola la rata sul debito che resta, che è anche il funzionamento
    del variabile italiano. Senza rimborsi e a tasso fermo il piano è `piano_ammortamento`.

    Quando il tasso sale tanto che la rata ferma non copre gli interessi, il debito cresce:
    gli interessi sono quelli maturati e il debito finale è quello dell'ultimo mese, così che
    pagato più debito finale faccia sempre importo più interessi. Il foglio Simulatore mutuo
    fa lo stesso conto da quando ADR-034 ne ha corretto le formule.
    """
    ipotesi = ipotesi or IpotesiSimulatore()
    if importo <= 0 or mesi <= 0:
        debito = max(importo, 0.0)
        return EsitoSimulazione([], 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0, 0, debito, debito == 0)

    rata_iniziale = _rata_in_mesi(importo, tasso_mensile(tasso_annuo, ipotesi.conversione), mesi)
    rate: list[RataSimulata] = []
    debito = importo
    interessi_totali = totale_pagato = rata_massima = massimo_esborso = 0.0
    for mese in range(1, max(mesi, MESI_MASSIMI_SIMULAZIONE) + 1):
        if debito <= 0:
            break
        tasso = tasso_del_mese(tasso_annuo, ipotesi.gradini, mese)
        i = tasso_mensile(tasso, ipotesi.conversione)
        interessi = debito * i
        dovuto = debito + interessi
        rata = rata_iniziale
        if ipotesi.effetto == "riduci_rata":
            rata = _rata_in_mesi(debito, i, max(mesi - mese + 1, 1))
        rata = min(rata, dovuto)
        extra = ipotesi.versamento_mensile
        if mese == ipotesi.mese_versamento_unico:
            extra += ipotesi.versamento_unico
        extra = max(min(extra, dovuto - rata), 0.0)
        pagato = rata + extra
        capitale = pagato - interessi
        residuo = debito - capitale
        if residuo <= DEBITO_ESTINTO:
            residuo = 0.0
        rate.append(
            RataSimulata(
                mese=mese,
                anno=(mese - 1) // 12 + 1,
                tasso_annuo=tasso,
                debito_iniziale=debito,
                interessi=interessi,
                rata=rata,
                versamento_extra=extra,
                pagato=pagato,
                quota_capitale=capitale,
                debito_residuo=residuo,
            )
        )
        interessi_totali += interessi
        totale_pagato += pagato
        rata_massima = max(rata_massima, rata)
        massimo_esborso = max(massimo_esborso, pagato)
        debito = residuo

    interessi_piano_base = rata_iniziale * mesi - importo
    return EsitoSimulazione(
        rate=rate,
        rata_iniziale=rata_iniziale,
        rata_massima=rata_massima,
        massimo_esborso=massimo_esborso,
        interessi_totali=interessi_totali,
        interessi_piano_base=interessi_piano_base,
        interessi_risparmiati=interessi_piano_base - interessi_totali,
        totale_pagato=totale_pagato,
        mesi_effettivi=len(rate),
        mesi_risparmiati=mesi - len(rate),
        debito_finale=debito,
        si_chiude=debito == 0,
    )


@dataclass(frozen=True)
class EsitoSurroga:
    """Il vecchio mutuo fino al mese prima della surroga, e il nuovo da lì in avanti."""

    mese: int
    debito_trasferito: float
    rata_attuale: float
    rata_nuova: float
    risparmio_rata: float
    mesi_residui: int
    mesi_nuovi: int
    interessi_residui: float
    interessi_nuovi: float
    costi: float
    risparmio_totale: float
    """Interessi evitati meno i costi. Negativo se la surroga allunga troppo il debito."""
    mese_pareggio: int | None
    """Mese, contato dall'erogazione, da cui gli interessi evitati superano i costi e non tornano
    sotto. Assente quando a fine piano la surroga non fa risparmiare."""
    rate: list[RataSimulata]


def surroga(
    importo: float,
    tasso_annuo: float,
    mesi: int,
    mese: int,
    nuovo_tasso_annuo: float,
    nuovi_mesi: int = 0,
    costi: float = 0.0,
) -> EsitoSurroga | None:
    """Trasferisce il debito a un nuovo tasso: dal mese indicato la rata è quella nuova.

    Il pareggio si misura sugli interessi e non sulle rate, perché con una durata più lunga
    la rata scende anche quando il debito costa di più: il solo confronto fra le rate
    direbbe che si risparmia mentre si sta soltanto rimandando. Per la stessa ragione il
    pareggio è quello definitivo: un piano più lungo può evitare interessi nei primi mesi e
    pagarne di più dopo. Restituisce niente quando non c'è un debito da trasferire in quel mese.
    """
    if mese < 1 or mese > mesi:
        return None
    vecchio = simula_mutuo(importo, tasso_annuo, mesi).rate
    if len(vecchio) < mese:
        return None
    debito = vecchio[mese - 1].debito_iniziale
    mesi_residui = mesi - mese + 1
    mesi_nuovi = nuovi_mesi if nuovi_mesi > 0 else mesi_residui
    resto = vecchio[mese - 1:]
    nuovo = simula_mutuo(debito, nuovo_tasso_annuo, mesi_nuovi).rate

    interessi_residui = interessi_nuovi = 0.0
    mese_pareggio = None
    for k in range(max(len(resto), len(nuovo))):
        if k < len(resto):
            interessi_residui += resto[k].interessi
        if k < len(nuovo):
            interessi_nuovi += nuovo[k].interessi
        # Mezzo centesimo di margine: due piani identici differiscono per arrotondamento, e
        # quel rumore non è un pareggio.
        if interessi_residui - interessi_nuovi - costi <= DEBITO_ESTINTO:
            mese_pareggio = None
        elif mese_pareggio is None:
            mese_pareggio = mese + k

    rate = list(vecchio[: mese - 1])
    for r in nuovo:
        numero = mese - 1 + r.mese
        rate.append(replace(r, mese=numero, anno=(numero - 1) // 12 + 1))
    return EsitoSurroga(
        mese=mese,
        debito_trasferito=debito,
        rata_attuale=resto[0].rata,
        rata_nuova=nuovo[0].rata,
        risparmio_rata=resto[0].rata - nuovo[0].rata,
        mesi_residui=mesi_residui,
        mesi_nuovi=mesi_nuovi,
        interessi_residui=interessi_residui,
        interessi_nuovi=interessi_nuovi,
        costi=costi,
        risparmio_totale=interessi_residui - interessi_nuovi - costi,
        mese_pareggio=mese_pareggio,
        rate=rate,
    )


# ---------------------------------------------------------------------------
# Confronto fra i regimi di locazione
# ---------------------------------------------------------------------------

@dataclass
class RigaRegime:
    regime: str
    scelto: bool
    confrontabile: bool
    motivo: str
    """Perché la riga non è confrontabile, vuoto se lo è."""
    canone_presunto: bool
    """Vero se la riga usa il canone dell'altra forma contrattuale, non dichiarato per questa."""
    posizione: int | None
    conto: ContoEconomico
    cash_flow: float
    rendimento_lordo: float
    rendimento_netto: float


@dataclass
class ConfrontoRegimi:
    righe: list[RigaRegime]
    """Prima le confrontabili per utile netto decrescente, poi le altre nell'ordine di REGIMI."""
    confrontabili: int
    migliore: str | None


def confronto_regimi(operazione: Operazione, analisi: IpotesiAnalisi | None = None) -> ConfrontoRegimi:
    """Lo stesso immobile sotto tutti e sei i regimi, ordinato per utile netto.

    Il canone libero e quello concordato non sono lo stesso numero, e confrontarli a parità
    di canone farebbe vincere sempre il concordato. Il canone della gestione appartiene alla
    forma del regime scelto, così che la riga scelta coincida con il conto economico
    dell'immobile; quello concordato si legge da `canone_concordato_mensile`, e una riga che
    deve usare il canone dell'altra forma lo dichiara in `canone_presunto`.

    Un regime senza ricavi dichiarati non è un regime in perdita: resta in fondo, senza
    posizione e con il motivo.
    """
    analisi = analisi or IpotesiAnalisi()
    scelto_concordato = "concordato" in operazione.gestione.regime
    ordinabili: list[RigaRegime] = []
    altre: list[RigaRegime] = []
    for regime in REGIMI:
        breve = regime.startswith("breve")
        concordato = "concordato" in regime
        canone = operazione.gestione.canone_mensile
        presunto = False
        if not breve and concordato != scelto_concordato:
            presunto = True
            if concordato and analisi.canone_concordato_mensile > 0:
                canone = analisi.canone_concordato_mensile
                presunto = False
        gestione = replace(operazione.gestione, regime=regime, canone_mensile=canone)
        v = valuta_operazione(replace(operazione, gestione=gestione), analisi)
        confrontabile = v.conto.canone_potenziale > 0
        motivo = ""
        if not confrontabile:
            motivo = "ricavi da locazione breve non dichiarati" if breve else "canone mensile non dichiarato"
        riga = RigaRegime(
            regime=regime,
            scelto=regime == operazione.gestione.regime,
            confrontabile=confrontabile,
            motivo=motivo,
            canone_presunto=presunto and confrontabile,
            posizione=None,
            conto=v.conto,
            cash_flow=v.metriche.cash_flow_annuo,
            rendimento_lordo=v.metriche.rendimento_lordo,
            rendimento_netto=v.metriche.rendimento_netto,
        )
        (ordinabili if confrontabile else altre).append(riga)

    ordinabili.sort(key=lambda r: -r.conto.utile_netto)
    for posizione, riga in enumerate(ordinabili, start=1):
        riga.posizione = posizione
    return ConfrontoRegimi(
        righe=ordinabili + altre,
        confrontabili=len(ordinabili),
        migliore=ordinabili[0].regime if ordinabili else None,
    )


# ---------------------------------------------------------------------------
# Proiezione pluriennale del flusso di cassa
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class AnnoProiezione:
    """Una riga del foglio Cash flow. Costi, imposta e rata sono importi positivi."""

    anno: int
    ricavo_lordo: float
    ricavo_effettivo: float
    costi_operativi: float
    imposta: float
    rata: float
    detrazione: float
    cash_flow: float
    cash_flow_cumulato: float
    """Parte dall'esborso iniziale con segno negativo, senza contare la vendita."""
    valore_immobile: float
    debito_residuo: float
    patrimonio_netto: float
    flusso: float
    """Il flusso per il tasso interno: nell'ultimo anno comprende la vendita."""


@dataclass(frozen=True)
class Proiezione:
    anni: list[AnnoProiezione]
    """L'anno zero è l'acquisto, poi un elemento per ogni anno dell'orizzonte."""
    cassa_cumulata: float
    incasso_vendita: float
    """Valore finale meno costi di vendita, debito residuo e imposta sulla plusvalenza."""
    imposta_plusvalenza: float
    tir: float | None
    """Assente se i flussi non hanno un tasso interno: zero sarebbe un rendimento, non un vuoto."""
    van: float
    multiplo: float
    anno_rientro: int | None
    """Primo anno in cui la cassa cumulata ripaga l'esborso senza vendere."""


def proiezione_cash_flow(operazione: Operazione, analisi: IpotesiAnalisi | None = None) -> Proiezione:
    """Il flusso di cassa anno per anno, con la vendita all'ultimo.

    Come nel foglio, i ricavi e la loro imposta seguono l'indicizzazione del canone, i costi
    seguono l'inflazione e la rata si ferma quando finisce il mutuo. L'imposta scala con il
    canone anche in IRPEF ordinaria, qui come nel foglio: se il canone indicizzato cambiasse
    scaglione, l'imposta vera sarebbe un po' più alta.
    """
    analisi = analisi or IpotesiAnalisi()
    v = valuta_operazione(operazione, analisi)
    f = operazione.finanziamento
    prezzo = operazione.immobile.prezzo
    esborso = v.costo.esborso_iniziale
    piano = piano_ammortamento(f.importo, f.tasso_annuo, f.durata_anni)
    interessi = interessi_per_anno(piano)

    cumulato = -esborso
    anni = [
        AnnoProiezione(
            0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, cumulato, prezzo, f.importo, prezzo - f.importo, -esborso
        )
    ]
    flussi = [-esborso]
    cassa = incasso = imposta_plus = 0.0
    anno_rientro = None
    for anno in range(1, analisi.orizzonte_anni + 1):
        crescita_canone = (1 + analisi.indicizzazione_canone) ** (anno - 1)
        crescita_costi = (1 + analisi.inflazione) ** (anno - 1)
        effettivo = v.conto.canone_effettivo * crescita_canone
        costi = v.conto.costi_operativi * crescita_costi
        imposta = v.conto.imposta * crescita_canone
        rata = v.rata_annua if anno <= f.durata_anni else 0.0
        detrazione = detrazione_interessi(
            interessi.get(anno, 0.0), operazione.acquirente.quota, analisi.abitazione_principale
        )
        cash_flow = effettivo - costi - imposta - rata + detrazione
        cassa += cash_flow
        cumulato += cash_flow
        if anno_rientro is None and cumulato >= 0:
            anno_rientro = anno
        valore = prezzo * (1 + analisi.rivalutazione_immobile) ** anno
        debito = debito_dopo_anni(piano, f.importo, anno)
        flusso = cash_flow
        if anno == analisi.orizzonte_anni:
            _, imposta_plus = plusvalenza_su_rivendita(
                valore, v.costo.costo_totale, anno, analisi.abitazione_principale
            )
            incasso = valore * (1 - analisi.costi_vendita) - debito - imposta_plus
            flusso += incasso
        flussi.append(flusso)
        anni.append(
            AnnoProiezione(
                anno=anno,
                ricavo_lordo=v.conto.canone_potenziale * crescita_canone,
                ricavo_effettivo=effettivo,
                costi_operativi=costi,
                imposta=imposta,
                rata=rata,
                detrazione=detrazione,
                cash_flow=cash_flow,
                cash_flow_cumulato=cumulato,
                valore_immobile=valore,
                debito_residuo=debito,
                patrimonio_netto=valore - debito,
                flusso=flusso,
            )
        )

    somma = 0.0
    for flusso in flussi:
        somma += flusso
    return Proiezione(
        anni=anni,
        cassa_cumulata=cassa,
        incasso_vendita=incasso,
        imposta_plusvalenza=imposta_plus,
        # `tir` risponde zero esatto solo quando non trova un cambio di segno.
        tir=tir(flussi) or None,
        van=van(flussi, analisi.tasso_sconto),
        multiplo=somma / esborso + 1 if esborso > 0 else 0.0,
        anno_rientro=anno_rientro,
    )


# ---------------------------------------------------------------------------
# Confronto fra comprare e restare in affitto investendo la differenza
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class EsitoConfronto:
    patrimonio_comprando: float
    patrimonio_affittando: float
    costi_proprietario: float
    """I costi annui di chi compra, al primo anno: poi crescono con l'inflazione."""

    @property
    def differenza(self) -> float:
        return self.patrimonio_comprando - self.patrimonio_affittando

    @property
    def conviene_comprare(self) -> bool:
        return self.differenza > 0


def costi_di_chi_abita(operazione: Operazione, analisi: IpotesiAnalisi | None = None) -> float:
    """I costi annui di chi vive nella casa che ha comprato, rata esclusa.

    Non sono i costi operativi della locazione. Il condominio è tutto suo, perché non c'è un
    inquilino che ne rimborsi una parte; la gestione affidata a terzi non c'è; l'IMU è quella
    della destinazione dichiarata, quindi nulla sull'abitazione principale non di lusso.
    """
    analisi = analisi or IpotesiAnalisi()
    immobile, gestione = operazione.immobile, operazione.gestione
    conto = conto_economico(immobile, gestione, analisi.reddito_altro)
    return (
        gestione.condominio_annuo
        + conto.manutenzione
        + conto.assicurazione
        + conto.ristrutturazione
        + imu_annua(
            immobile.rendita_catastale,
            gestione.aliquota_imu,
            immobile.categoria,
            abitazione_principale=analisi.abitazione_principale,
        )
    )


def confronto_compra_o_affitta(operazione: Operazione, analisi: IpotesiAnalisi | None = None) -> EsitoConfronto:
    """Confronta il patrimonio finale nei due scenari, a parità di esborso.

    L'impostazione riprende quella dei fogli di Paolo Coletti: chi compra immobilizza
    l'esborso iniziale e ogni anno paga la rata e i costi del proprietario, meno la detrazione
    degli interessi se è abitazione principale; chi affitta investe lo stesso esborso e ogni
    anno investe, o disinveste, la differenza fra quelle uscite e il canone. Costi e canone
    crescono con l'inflazione, la rata no. Alla fine si confrontano il valore dell'immobile al
    netto dei costi di vendita e del debito residuo, e il portafoglio al netto dell'imposta sul
    guadagno. È lo stesso calcolo del foglio Confronto affitto.
    """
    analisi = analisi or IpotesiAnalisi()
    f = operazione.finanziamento
    v = valuta_operazione(operazione, analisi)
    piano = piano_ammortamento(f.importo, f.tasso_annuo, f.durata_anni)
    interessi = interessi_per_anno(piano)
    costi = costi_di_chi_abita(operazione, analisi)

    portafoglio = versato = v.costo.esborso_iniziale
    for anno in range(1, analisi.orizzonte_anni + 1):
        crescita = (1 + analisi.inflazione) ** (anno - 1)
        rata = v.rata_annua if anno <= f.durata_anni else 0.0
        detrazione = detrazione_interessi(
            interessi.get(anno, 0.0), operazione.acquirente.quota, analisi.abitazione_principale
        )
        canone = analisi.canone_alternativo_mensile * 12 * crescita
        differenza = rata + costi * crescita - detrazione - canone
        portafoglio = portafoglio * (1 + analisi.rendimento_portafoglio) + differenza
        versato += differenza

    valore = operazione.immobile.prezzo * (1 + analisi.rivalutazione_immobile) ** analisi.orizzonte_anni
    debito = debito_dopo_anni(piano, f.importo, analisi.orizzonte_anni)
    guadagno = max(portafoglio - versato, 0.0)
    return EsitoConfronto(
        patrimonio_comprando=valore * (1 - analisi.costi_vendita) - debito,
        patrimonio_affittando=portafoglio - guadagno * P.FINANZA.tassazione_rendite_finanziarie,
        costi_proprietario=costi,
    )


# ---------------------------------------------------------------------------
# Prezzo: massimo sostenibile e sensibilità
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class PrezzoMassimo:
    """La soluzione di ADR-016 con i suoi addendi in vista e la propria verifica."""

    rendimento_obiettivo: float
    prezzo: float | None
    """Negativo se nessun prezzo raggiunge l'obiettivo, assente se l'equazione non ha soluzione."""
    raggiungibile: bool
    scarto_dal_prezzo: float | None
    """Prezzo massimo meno prezzo trattato: negativo è lo sconto da ottenere."""
    costo_totale_sostenibile: float | None
    quota_costi_sul_prezzo: float
    costi_fissi: float
    costi_annui_sul_prezzo: float
    registro_al_minimo: bool
    """Vero se a quel prezzo l'imposta di registro è quella minima di legge."""
    rendimento_verificato: float | None
    """Rendimento ricalcolato a quel prezzo con il modello intero."""
    scarto_verifica: float | None


def prezzo_massimo(operazione: Operazione, analisi: IpotesiAnalisi | None = None) -> PrezzoMassimo:
    """Il prezzo a cui il rendimento netto è esattamente quello obiettivo, a mutuo fermo.

    Il costo totale è P*(1+k)+c, l'utile è utile_base-(P-prezzo)*m, e imporre il rapporto
    pari all'obiettivo dà (utile_base+prezzo*m-obiettivo*c)/(obiettivo*(1+k)+m).

    Il foglio si ferma lì e lascia allo scarto il compito di segnalare il minimo di legge del
    registro, che rende il costo lineare a tratti. Qui il secondo tratto si risolve: se al
    prezzo trovato l'imposta proporzionale sta sotto il minimo, il registro passa fra i costi
    fissi e l'equazione si riscrive. La soluzione resta unica perché al crescere del prezzo
    il rendimento scende sempre.
    """
    analisi = analisi or IpotesiAnalisi()
    t = P.IMPOSTE_TRASFERIMENTO
    immobile, acquirente = operazione.immobile, operazione.acquirente
    v = valuta_operazione(operazione, analisi)
    obiettivo = analisi.rendimento_obiettivo
    imposte = v.costo.imposte

    aliquota = aliquota_trasferimento(immobile, acquirente)
    su_valore_catastale = (
        not immobile.venditore_impresa and acquirente.prezzo_valore and immobile.rendita_catastale > 0
    )
    k = operazione.costi.provvigione_aliquota * (1 + P.COSTI.iva_su_provvigione)
    c = (
        imposte.ipotecaria
        + imposte.catastale
        + v.costo.notaio_compravendita
        + v.costo.altri_costi
        + v.costo.notaio_mutuo
        + v.costo.sostitutiva_mutuo
        + v.costo.istruttoria
        + v.costo.perizia
    )
    if immobile.venditore_impresa or su_valore_catastale:
        c += imposte.registro
    m = operazione.gestione.manutenzione_su_valore + (
        P.COSTI.ristrutturazione_su_valore / P.COSTI.anni_fra_ristrutturazioni
    )

    def risolvi(k_: float, c_: float) -> float | None:
        denominatore = obiettivo * (1 + k_) + m
        if denominatore <= 0:
            return None
        return (v.conto.utile_netto + immobile.prezzo * m - obiettivo * c_) / denominatore

    al_minimo = su_valore_catastale and imposte.registro == t.registro_minimo
    if su_valore_catastale:
        prezzo = risolvi(k, c)
    else:
        prezzo = risolvi(k + aliquota, c)
        if not immobile.venditore_impresa and prezzo is not None and prezzo * aliquota < t.registro_minimo:
            al_minimo = True
            c += t.registro_minimo
            prezzo = risolvi(k, c)
        else:
            k += aliquota

    verificato = None
    if prezzo is not None:
        verificato = valuta_operazione(_a_prezzo(operazione, prezzo), analisi).metriche.rendimento_netto
    return PrezzoMassimo(
        rendimento_obiettivo=obiettivo,
        prezzo=prezzo,
        raggiungibile=prezzo is not None and prezzo > 0,
        scarto_dal_prezzo=prezzo - immobile.prezzo if prezzo is not None else None,
        costo_totale_sostenibile=v.conto.utile_netto / obiettivo if obiettivo > 0 else None,
        quota_costi_sul_prezzo=k,
        costi_fissi=c,
        costi_annui_sul_prezzo=m,
        registro_al_minimo=al_minimo,
        rendimento_verificato=verificato,
        scarto_verifica=verificato - obiettivo if verificato is not None else None,
    )


VARIAZIONI_PREZZO = (-0.20, -0.15, -0.10, -0.05, 0.0, 0.05, 0.10)


@dataclass(frozen=True)
class RigaPrezzo:
    variazione: float
    prezzo: float
    imposte: float
    costi_accessori: float
    costo_totale: float
    esborso_iniziale: float
    utile_netto: float
    rendimento_netto: float
    cash_flow: float


def sensibilita_prezzo(
    operazione: Operazione,
    analisi: IpotesiAnalisi | None = None,
    variazioni: Sequence[float] = VARIAZIONI_PREZZO,
) -> list[RigaPrezzo]:
    """Rendimento e cassa al variare del prezzo, a mutuo fermo e senza approssimazioni.

    Ogni riga rivaluta l'operazione intera a quel prezzo. Il foglio Scenari corregge l'utile
    per la manutenzione e per la quota di ristrutturazione, le due voci che seguono il prezzo,
    e arriva agli stessi numeri.
    """
    righe = []
    for variazione in variazioni:
        prezzo = operazione.immobile.prezzo * (1 + variazione)
        v = valuta_operazione(_a_prezzo(operazione, prezzo), analisi)
        righe.append(
            RigaPrezzo(
                variazione=variazione,
                prezzo=prezzo,
                imposte=v.costo.imposte.totale,
                costi_accessori=v.costo.costi_accessori,
                costo_totale=v.costo.costo_totale,
                esborso_iniziale=v.costo.esborso_iniziale,
                utile_netto=v.conto.utile_netto,
                rendimento_netto=v.metriche.rendimento_netto,
                cash_flow=v.metriche.cash_flow_annuo,
            )
        )
    return righe


# ---------------------------------------------------------------------------
# I tre scenari
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class IpotesiScenario:
    """Che cosa cambia rispetto alla base. Assente significa che resta il valore della base."""

    nome: str
    fattore_canone: float = 1.0
    mesi_sfitto: float | None = None
    morosita: float | None = None
    variazione_tasso: float = 0.0
    rivalutazione: float | None = None


SCENARI_PREDEFINITI = (
    IpotesiScenario("pessimistico", 0.85, 3.0, 0.08, 0.015, -0.01),
    IpotesiScenario("base"),
    IpotesiScenario("ottimistico", 1.1, 0.5, 0.0, -0.005, 0.03),
)


@dataclass(frozen=True)
class EsitoScenarioPrevisto:
    nome: str
    canone_mensile: float
    mesi_sfitto: float
    morosita: float
    tasso_annuo: float
    rivalutazione: float
    ricavo_effettivo: float
    costi_operativi: float
    noi: float
    imposta: float
    utile_netto: float
    rata_annua: float
    cash_flow: float
    rendimento_netto: float
    dscr: float
    valore_finale: float
    debito_residuo: float
    patrimonio_netto: float
    """A fine orizzonte, al netto dei costi di vendita e del debito."""


def scenari(
    operazione: Operazione,
    analisi: IpotesiAnalisi | None = None,
    ipotesi: Sequence[IpotesiScenario] = SCENARI_PREDEFINITI,
) -> list[EsitoScenarioPrevisto]:
    """La stessa operazione sotto ipotesi diverse, ciascuna rivalutata per intero.

    Il foglio tassa sempre con la cedolare sul canone libero. Qui vale il regime scelto: con
    quello libero i due coincidono, anche con la gestione affidata a terzi. Sulla locazione breve il fattore agisce sui ricavi dichiarati, e sfitto e
    morosità non entrano perché quel ricavo è già quello delle notti occupate.
    """
    analisi = analisi or IpotesiAnalisi()
    esiti = []
    for s in ipotesi:
        g, f = operazione.gestione, operazione.finanziamento
        gestione = replace(
            g,
            canone_mensile=g.canone_mensile * s.fattore_canone,
            ricavi_lordi_brevi_annui=g.ricavi_lordi_brevi_annui * s.fattore_canone,
            mesi_sfitto_annui=g.mesi_sfitto_annui if s.mesi_sfitto is None else s.mesi_sfitto,
            morosita=g.morosita if s.morosita is None else s.morosita,
        )
        finanziamento = replace(f, tasso_annuo=max(f.tasso_annuo + s.variazione_tasso, 0.0))
        rivalutazione = analisi.rivalutazione_immobile if s.rivalutazione is None else s.rivalutazione
        v = valuta_operazione(replace(operazione, gestione=gestione, finanziamento=finanziamento), analisi)
        piano = piano_ammortamento(f.importo, finanziamento.tasso_annuo, f.durata_anni)
        valore = operazione.immobile.prezzo * (1 + rivalutazione) ** analisi.orizzonte_anni
        debito = debito_dopo_anni(piano, f.importo, analisi.orizzonte_anni)
        esiti.append(
            EsitoScenarioPrevisto(
                nome=s.nome,
                canone_mensile=gestione.canone_mensile,
                mesi_sfitto=gestione.mesi_sfitto_annui,
                morosita=gestione.morosita,
                tasso_annuo=finanziamento.tasso_annuo,
                rivalutazione=rivalutazione,
                ricavo_effettivo=v.conto.canone_effettivo,
                costi_operativi=v.conto.costi_operativi,
                noi=v.conto.noi,
                imposta=v.conto.imposta,
                utile_netto=v.conto.utile_netto,
                rata_annua=v.rata_annua,
                cash_flow=v.metriche.cash_flow_annuo,
                rendimento_netto=v.metriche.rendimento_netto,
                dscr=v.metriche.dscr,
                valore_finale=valore,
                debito_residuo=debito,
                patrimonio_netto=valore * (1 - analisi.costi_vendita) - debito,
            )
        )
    return esiti
