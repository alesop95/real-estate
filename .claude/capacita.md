# Indice delle capacità
<!-- generato da capacita-progetto.py: non modificare, si rigenera con --scrivi -->

Prima di costruire a mano si pesca qui; ciò che manca si cerca con `python .claude/templates/tools/cerca-pacchetto.py --progetto . <parole>`.

## Diagrammi, grafi e memoria

| Bisogno | Pacchetto | Comando | Stato |
|---|---|---|---|
| diagramma versionato (.mmd) | `diagrams` | `node .claude/templates/tools/render-diagrams.mjs` | rimandato |
| diagramma modificabile o di rete (.drawio) | `drawio-skill` | skill | rifiutato |
| diagramma per una pagina (HTML, SVG) | `diagram-design` | skill | rifiutato |
| grafo del codice o dei documenti | `graphify` | `graphify . (CLI)` | rifiutato |
| impatto di un oggetto nel codice | `analisi-codice` | skill | presente |
| cercare nella memoria | `vault-di-progetto` | `python .claude/templates/vault-di-progetto/tools/vault-progetto.py trova <parole>` | rifiutato |

## Pacchetti adottati

- `andrej-karpathy-skills` → `/plugin marketplace add multica-ai/andrej-karpathy-skills`
- `anonymization` → `python tools/Test-Anonymization.py`
- `anti-slop` → `python tools/lint-prosa.py`
- `code-simplifier` → `/plugin marketplace add anthropics/claude-plugins-official`
- `documentazione-didattica` → `python tools/indice-refactor.py`
- `fix-typography` → `python tools/fix-accents.py`
- `guardia-pubblicazione` → `python tools/guardia-pubblicazione.py`
- `latex` → skill `latex-build`
- `md-unwrap` → `python tools/md-unwrap.py`
- `memoria-di-progetto` → `python tools/lint-memoria.py`
- `pipeline-app` → skill `pipeline-app`
- `ponytail` → voce in PACKAGES.md
- `readme-sync` → `python tools/sync-readme.py`
- `superpowers` → `/plugin install superpowers@claude-plugins-official`
- `verifica-link` → `python tools/verifica-link-progetto.py`

## Strumenti in tools/ non nominati in CLAUDE.md

`check-eol`, `check-visibilita`, `collega-riferimenti`, `fix-accents`, `fix-dashes`, `fix-missing-accents`, `guardia-pubblicazione`, `indice-refactor`, `latest-screenshot`, `lint-md-commands`, `lint-md-tables`, `lint-memoria`, `lint-prosa`, `lint-ui`, `md-unwrap`, `misura-istruzioni`, `presidio-segreti`, `proponi-covers-paths`, `sync-codex-skills`, `verifica-link-progetto`, `verifica-milestone`, `verifica-ripresa`, `verifica-schede`
