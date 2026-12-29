# Strumenti di progetto

Due famiglie. `valuta.py` e `genera-motore.py` sono del progetto, e i loro comandi stanno nel `CLAUDE.md` e in `docs/manuale-operativo.md`. Gli altri arrivano dai pacchetti del template registrati in `.claude/pacchetti.json`: si correggono nel template e non qui, perché la passata di allineamento li riporta alla versione comune. La configurazione di ciascuno sta invece in un file accanto, ed è del progetto.

Tutti si lanciano dalla radice con `python tools/<nome>`. Dove la colonna dice che lo strumento riscrive, la verifica senza modifiche si chiede con `--check`, che manca al solo `indice-refactor.py`.

| Strumento | Che cosa controlla | Riscrive | Configurazione |
|---|---|---|---|
| `chiudi-sessione.ps1`, `chiudi-sessione.sh` | esegue insieme i controlli qui sotto; con `-SoloControlli` si ferma lì, senza quell'opzione esegue commit, push e pulizia della sessione | sì, senza `-SoloControlli` | `controlli-progetto.txt` |
| `Test-Anonymization.py` | dati di terzi e importi di trattativa nei file pubblicabili | no | `_notes/.anonymization-patterns.json`, privato |
| `guardia-pubblicazione.py` | cartelle private ignorate da git, documenti impaginati tracciati per errore | no | nessuna |
| `check-visibilita.py` | la visibilità dichiarata nel `CLAUDE.md` contro quella osservata | no | nessuna |
| `presidio-segreti.py` | chiavi e token nei file in stage, con gitleaks; se gitleaks manca il commit si ferma | no | nessuna |
| `check-eol.py` | fini riga miste nello stesso file | no | nessuna |
| `md-unwrap.py` | paragrafi Markdown spezzati su più righe | sì | nessuna |
| `fix-accents.py`, `fix-missing-accents.py` | accenti scritti con l'apostrofo o mancanti | sì | `accents-exclude.txt` |
| `fix-dashes.py` | trattini lunghi | sì | `dashes-exclude.txt` |
| `test-tipografia.py` | prove interne degli strumenti tipografici | no | nessuna |
| `lint-prosa.py`, `lint-ui.py` | segni ricorrenti di testo e di interfaccia generici, come avvisi | no | nessuna |
| `lint-md-commands.py` | comandi spezzati su più righe nei blocchi di shell | no | nessuna |
| `lint-md-tables.py` | tabelle con celle mancanti o interrotte | no | `tables-exclude.txt` |
| `lint-memoria.py` | commit senza voce nel work-log | no | nessuna |
| `lint-didattica.py` | schede e racconto dello studio didattico | no | `didattica.json` |
| `indice-refactor.py` | genera un indice delle schede didattiche | sì | nessuna |
| `proponi-covers-paths.py` | propone i percorsi coperti da una scheda | no | nessuna |
| `verifica-schede.py` | schede di contesto superate dal codice che coprono | no | `schede-narrative.txt` |
| `verifica-link-progetto.py` | indirizzi citati e assenti da `docs/fonti.md` | no | `verifica-link-progetto.json`, `link-non-fonti.json` |
| `collega-riferimenti.py` | percorsi citati nella prosa e non collegati | sì | nessuna |
| `sync-readme.py` | indice e collegamenti del README, scrive con `--write` | sì | nessuna |
| `misura-istruzioni.py` | peso delle istruzioni caricate all'avvio, contro la soglia di 100.000 caratteri | no | nessuna |
| `verifica-ripresa.py`, `verifica-milestone.py` | il file di ripresa contro lo stato di git; la completezza di un traguardo prima del commit | no | nessuna |
| `sync-codex-skills.py` | wrapper delle skill per Codex | sì | nessuna |
| `latest-screenshot.ps1` | percorso dell'ultima schermata salvata | no | nessuna |
| `verifica-excel.ps1` | ricalcolo del workbook in Excel | no | nessuna |

Un'esclusione in uno dei file di configurazione porta sempre il motivo accanto. Un riscontro vero si corregge alla fonte e non si esclude.
