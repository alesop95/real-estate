# 22. Il terzo testimone

> Deep-dive della voce 22 di [`studio-didattico-master.md`](studio-didattico-master.md). Riguarda `src/immobiliare/calcoli.py`, `src/immobiliare/excel_builder.py`, `app/src/motore/motore.ts`, `tests/test_simulatore.py` e la decisione ADR-034. Il pattern vale quando lo stesso modello esiste in più implementazioni e le si confronta per fidarsene.

## Che cosa dimostrano i vettori, e che cosa no

La voce 14 ha legato il motore TypeScript a quello Python con vettori di riscontro generati dal secondo. Quel presidio dimostra che i due dicono la stessa cosa. Non dimostra che la cosa sia giusta: un errore nel motore Python entra nei vettori, e il TypeScript viene obbligato a riprodurlo.

Il 25 dicembre 2026 il simulatore del mutuo, gli scenari e il confronto dei regimi, che esistevano soltanto come formule del workbook, sono stati scritti nel motore. Per la prima volta le stesse grandezze avevano un'implementazione nata in modo indipendente contro cui misurarsi, e il confronto ha trovato errori da entrambe le parti.

## Primo caso: sbagliava il motore

Sulla locazione breve non c'è un inquilino su cui ripartire gli oneri accessori, quindi il condominio resta tutto al proprietario. Il foglio lo sapeva: le prime tre colonne moltiplicano per la quota, l'ultima no.

```python
# src/immobiliare/excel_builder.py
riga_conf("Spese condominiali a carico", "=-condominio*quota_condominio", "=-condominio*quota_condominio", "=-condominio*quota_condominio", "=-condominio")
```

Il motore applicava la quota della locazione lunga a tutti i regimi. Nel TypeScript e nel Python la riga era la stessa, e i vettori erano verdi. La correzione è identica nei due linguaggi.

```python
# src/immobiliare/calcoli.py
# Sulla breve non c'è un inquilino su cui ripartire gli oneri accessori, come nel foglio.
quota_condominio = 1.0 if breve else gestione.quota_condominio_a_carico_proprietario
```

Sul caso di riferimento, con milleduecento euro di condominio e una quota del quaranta per cento, l'errore premiava la locazione breve di 720 euro l'anno, proprio nel confronto che serve a scegliere fra breve e lunga.

## Secondo caso: sbagliava il foglio

Se il tasso sale molto e la rata resta ferma, a un certo punto la rata non copre più gli interessi e il debito ricomincia a crescere. Il foglio leggeva il debito finale come il minimo della colonna, e sommava i soli interessi coperti dalla rata.

```python
# prima
r = S.campo(ws, r, "Debito residuo alla fine del piano", "=MIN(sim_debito)", S.EURO,
# dopo
r = S.campo(ws, r, "Debito residuo alla fine del piano", "=INDEX(sim_debito,ROWS(sim_debito))", S.EURO,
```

Il minimo è una scorciatoia corretta finché il debito scende sempre, cioè in tutti i casi che si provano per primi. Con novantamila euro al 3,2 per cento e tre aumenti fino a 3,78 punti, il debito finale è di 203.182 euro mentre il minimo della colonna vale 84.530. Il secondo numero, ricostruito con il motore, è quello che la vecchia formula avrebbe letto. Il foglio dichiarava già che il piano non si chiudeva, ma accanto mostrava meno della metà del debito vero.

Per decidere chi avesse ragione è bastata un'identità contabile, che non dipende da nessuna delle due implementazioni: ciò che si è pagato più ciò che si deve ancora è uguale al capitale più gli interessi maturati.

```python
# tests/test_simulatore.py
assert vicini(e.totale_pagato, EXCEL.aperto_versato)
assert vicini(e.interessi_totali, EXCEL.aperto_interessi)
assert vicini(e.debito_finale, EXCEL.aperto_debito)
assert vicini(e.totale_pagato + e.debito_finale, 90_000 + e.interessi_totali)
```

## Terzo caso: una quota del prezzo lasciata ferma

La tabella del rendimento al variare del prezzo correggeva l'utile per la manutenzione, che è una quota del prezzo, e dimenticava l'accantonamento per la ristrutturazione di fine ciclo, che lo è anch'esso.

```python
# prima
utile_v = f"utile_locazione-({prezzo_v}-prezzo)*manut_pct"
# dopo
utile_v = f"utile_locazione-({prezzo_v}-prezzo)*(manut_pct+ristrutt_pct/ristrutt_anni)"
```

Il motore non poteva cadere nello stesso errore, perché `valuta_operazione` cambia il prezzo e ricalcola tutto da capo. Il foglio corregge invece un risultato già calcolato, ed è la forma da guardare con più sospetto in qualunque tabella di sensibilità: ogni voce che dipende dalla variabile mossa va ricordata a mano. È lo stesso genere di approssimazione che ADR-016 aveva tolto dal prezzo massimo.

## I numeri di Excel stanno nelle prove

La classe `EXCEL` di `tests/test_simulatore.py` contiene i valori letti da Excel dopo un ricalcolo completo, con accanto gli ingressi che li hanno prodotti, e le prove pretendono che il motore li riproduca entro un miliardesimo relativo. Sono numeri copiati, cosa che altrove il progetto evita, e qui il motivo per copiarli è che vengono da un programma diverso. Se li generasse il motore non testimonierebbero niente.

Hanno un limite: sono una fotografia di quel giorno. Una modifica al foglio non li aggiorna da sé, e va seguita da una nuova lettura con Excel.

## Come si estende il pattern

Quando due implementazioni divergono non si parte da quella che si considera di riferimento. Si cerca una proprietà che debba valere comunque, come il pareggio fra pagato e dovuto, oppure si torna alla regola del mondo reale, come chi paga il condominio quando manca l'inquilino. Poi si corregge chi sbaglia e si scrive la prova che fissa l'accordo.

Le differenze che restano perché sono volute si dichiarano nel codice con la ragione. Una divergenza senza spiegazione, fra sei mesi, è indistinguibile da un difetto.
