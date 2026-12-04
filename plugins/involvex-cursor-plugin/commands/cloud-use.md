---
name: cloud-use
description: Commit + push, then start a cloud agent that tests the changes with computer use
---

# Cloud-Use

Alle lokalen Änderungen committen und den aktuellen Branch pushen. Danach einen separaten Cloud-Agenten starten, der die Änderungen per Computer Use testet. Computer Use läuft nur in der Cloud.

## Schritte

1. `git status` ausführen. Läuft ein Merge, Rebase, Cherry-pick oder Revert, oder gibt es Konflikte, hier stoppen und das melden. Nichts committen, nichts pushen, keinen Cloud-Agenten starten.
2. Prüfen, dass keine Secrets gestaged sind oder committet werden sollen (`.env*`, `*.pem`, `*.key`, `.npmrc`, Tokens). Wenn ja, stoppen und die Treffer melden.
3. Alle Änderungen mit einer passenden Message committen und den aktuellen Branch pushen: `git push -u origin HEAD`. Gibt es nichts zu committen, keinen leeren Commit anlegen und trotzdem pushen.
4. `grok --version` prüfen. Ist grok älter als 2.0, dem Nutzer sagen, `grok update` auszuführen, und keinen Cloud-Agenten starten. Ab grok CLI 2.0 einen separaten Cloud-Agenten aus der Shell starten:

```bash
grok cloud send --push -m "Teste die aktuellen Änderungen auf diesem Branch per Computer Use: App bauen und starten, die geänderten UI-Teile durchklicken, Fehler beheben und Screenshots als Nachweis machen. Committe und pushe Fixes auf denselben Branch und öffne einen PR. Zusätzlich: $ARGUMENTS"
```

`$ARGUMENTS` sind die zusätzlichen Anweisungen, die nach dem Slash-Command eingegeben wurden.

5. Den Cloud-Agent-Link und den Branch-Namen aus der Ausgabe zurückmelden. Optional mit `grok cloud list --format text` gegenchecken.

## Harte Regeln

- Auf diesem lokalen PC kein Computer Use verwenden.
- Den Cloud-Agenten nicht abwarten und nicht pollen.
- Meldet `grok cloud send` „may have been created“, nicht erneut senden. Zuerst `grok cloud list --format text` ausführen und den vorhandenen Lauf melden.
