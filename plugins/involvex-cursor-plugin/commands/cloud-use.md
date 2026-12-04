---
name: cloud-use
description: Commit + push, then start a cloud agent that tests the changes with computer use
---

# Cloud-Use

Alle lokalen Änderungen committen und den aktuellen Branch pushen. Danach einen separaten Cloud-Agenten starten, der die Änderungen per Computer Use testet. Computer Use läuft nur in der Cloud.

## Schritte

1. `git status` ausführen. Läuft ein Merge, Rebase, Cherry-pick oder Revert, gibt es Konflikte, oder ist HEAD detached, hier stoppen und das melden. Nichts committen, nichts pushen, keinen Cloud-Agenten starten.
2. `grok --version` prüfen, bevor etwas committet oder gepusht wird. Fehlt grok oder ist es älter als 2.0, dem Nutzer sagen, `grok update` auszuführen, und stoppen. Nichts committen, nichts pushen, keinen Cloud-Agenten starten.
3. Secrets prüfen und bei einem Treffer stoppen. Pfade melden, keine Secret-Werte. Geprüft wird:
   - Was gestaged ist oder committet werden soll: `.env*` (ohne Templates wie `.env.example`), `*.pem`, `*.key`, `.npmrc`, Tokens, sowie `credentials.json`, `*.pfx`, `*.p12` und private Schlüssel (`id_rsa`, `id_ed25519`, nicht `*.pub`).
   - Dieselben Muster in Commits, die `git push` noch senden würde. Ohne Upstream ist das der gesamte lokale Branch.
   - Eine Secret-Datei, die nicht lesbar ist, zählt als Treffer.
   Unmittelbar vor `git commit` die Prüfung auf genau dem Inhalt wiederholen, der committet würde.
4. Alle Änderungen mit einer passenden Message committen. Gibt es nichts zu committen, keinen leeren Commit anlegen. Danach den aktuellen Branch pushen: `git push -u origin HEAD`. Schlägt der Push fehl, den Fehler melden und stoppen. Keinen Cloud-Agenten starten.
5. Einmal `grok cloud list --format text` ausführen. Läuft auf diesem Branch schon ein Cloud-Agent, keinen zweiten starten, den vorhandenen Link und den Branch melden und stoppen. Sonst ab grok CLI 2.0 einen separaten Cloud-Agenten aus der Shell starten. Die Message exakt so als ein literales Argument an `-m` übergeben. Den Zusatztext nicht von der Shell auswerten lassen: kein `$()`, keine Backticks, keine aufgebrochenen Anführungszeichen. `$ARGUMENTS` ist nur der wörtliche Zusatz nach dem Slash-Command.

```bash
grok cloud send --push -m "Teste die aktuellen Änderungen auf diesem Branch per Computer Use: App bauen und starten, die geänderten UI-Teile durchklicken, Fehler beheben und Screenshots als Nachweis machen. Committe und pushe Fixes auf denselben Branch und öffne einen PR. Zusätzlich: $ARGUMENTS"
```

6. Den Cloud-Agent-Link und den Branch-Namen aus der Ausgabe zurückmelden.

## Harte Regeln

- Auf diesem lokalen PC kein Computer Use verwenden.
- Den Cloud-Agenten nicht abwarten und nicht pollen. Die eine List-Abfrage vor dem Start ist kein Warten.
- Meldet `grok cloud send` „may have been created“, nicht erneut senden. Zuerst `grok cloud list --format text` ausführen und den vorhandenen Lauf melden.
