# Sprint 2 · Start und technische Verifikation

Geprüfter Rechner am 9. Dezember 2026 war macOS `26.6.2`, ARM64. Web-Lauf mit Node `24.14.0`, npm `11.9.0`, Vite `8.4.2`, Playwright `1.62.1` und Chromium `151.0.7922.34`. Die Tests der MRDF-Pipeline liefen mit CPython `3.8.20`, PyTorch `1.13.1`, Pillow `10.1.0` und dem mitgelieferten Fairseq. Die Datentests liefen mit CPython `3.13.7` und `ffprobe` `8.0.1`. Das Interface meldet `1.2.0`, Sitzungs-JSON `1.1.0`, Szenario-JSON `1.0.0` und Erklärungsfreigabe `demo-explanations-v1`.

## Lokaler Webstart

```bash
cd sprint2/interface
npm ci
npm run dev
```

`http://127.0.0.1:5173/` öffnet die beiden Visualisierungen. Unter `http://127.0.0.1:5173/?view=study` mit `DEMO-02` beginnen, um alle vier Bedingungen zu erreichen. Nach fünf Ersturteilen erscheinen die Stufen `1, 2, 4, 3, 1`. Nach fünf Zweiturteilen und Rückmeldungen kann das Sitzungs-JSON heruntergeladen werden. Die freie Visualisierungsansicht und die Studienstufen verwenden geprüfte JSON-Dateien. Die sieben Erklärungen sind bereits lokal verfügbar. Ollama wird nur zum Erzeugen neuer Entwürfe benötigt.

Eigene Vite-Dev- und Preview-Server dieses Projekts vor dem Testlauf beenden. Vite verhindert parallele Instanzen desselben Befehlstyps auch auf verschiedenen Ports.

```bash
PLAYWRIGHT_SKIP_BROWSER_GC=1 npx playwright install chromium
npm test
```

`npm test` erzeugt einen Produktionsbuild und prüft Dev und Build-Vorschau auf Ports `4173` und `4174`. Für eine separate Vorschau nach dem Testlauf aus demselben Verzeichnis `npm run build` und dann `npm run preview` ausführen. Für den geprüften lokalen Aufbau wird ausschließlich Loopback verwendet.

## CPU, Diagnose und Daten

Aus dem Repository-Hauptverzeichnis. Für den Neuaufbau ist `uv` erforderlich. Der Online-Zugriff auf Paketquellen ist nötig, wenn der lokale Cache die Pins noch nicht enthält. Auf macOS können native Build-Werkzeuge für aus Quellen gebaute Abhängigkeiten erforderlich sein. Die vorhandene [CPU-Paketliste](../requirements-cpu.txt) und das Fairseq-Archiv verwenden.

```bash
uv venv --python 3.8.20 .venv-mrdf38
uv pip install --python .venv-mrdf38/bin/python -r sprint2/requirements-cpu.txt
.venv-mrdf38/bin/python -B -m zipfile -e fairseq/fairseq.zip .venv-mrdf38/lib/python3.8/site-packages
.venv-mrdf38/bin/python -B -m sprint2.test_mrdf_ce_cpu
.venv-mrdf38/bin/python -B -m sprint2.test_mrdf_ce_initialization --variant original
.venv-mrdf38/bin/python -B -m sprint2.test_mrdf_ce_initialization --variant corrected
.venv-mrdf38/bin/python -B -m unittest -v sprint2.visualization.test_mrdf
```

Für den Standardbibliothek-Generator und die separaten Schema- und Zeitstempeltests ebenfalls vom Repository-Hauptverzeichnis aus starten. Der Zeitstempeltest benötigt `ffprobe` im Suchpfad.

```bash
uv venv --python "$(command -v python3)" .venv-visualization
uv pip install --python .venv-visualization/bin/python -r sprint2/visualization/requirements-tests.txt
.venv-visualization/bin/python -B -m unittest -v sprint2.visualization.test_data

mrdf_repro_dir="$(mktemp -d)"
python3 -B -m sprint2.visualization.generate --seed 2602 --output-dir "$mrdf_repro_dir"
diff -rq sprint2/visualization/examples "$mrdf_repro_dir"
```

## Ergebnisse

| Prüfung | Tatsächlicher Befund |
| --- | --- |
| CPU-Forward | Exitcode 0. Die fünf Ausgabeformen und je `[2, 4, 2]` für beide Schritt-Klassifikatoren wurden geprüft. Der Lauf bestand auch in einer frisch eingerichteten Umgebung. Ein erster Offline-Installationsversuch scheiterte am nicht vollständigen Paketcache. Die dokumentierte Online-Installation installierte alle 62 Pins und der anschließende Lauf bestand. |
| Diagnose und Basiscommit | Originalvariante mit 0 und Testvariante mit 12 Transformer-Schichten bestanden jeweils alle Assertions zu Kontext und Padding. Das Diagnose-stdout der Originalvariante war mit dem unveränderten Basiscommit `8fe102e9abc59b218f752d2042c6b855a68e7c99` bytegleich. |
| Datensuite und Ausleseadapter | Neun Datentests und ein MRDF-Integrationstest bestanden. Schema, Seed, Zeitstempel, Gültigkeit und Clipmittel waren Gegenstand der Prüfung. Die beiden Ausgaben des Generators unter Python 3.13 und 3.8 mit Seed `2602` waren mit den Beispielen im Repository bytegleich. |
| Build und Playwright | TypeScript-Typcheck, Produktionsbuild und **22 von 22 Tests** bestanden. Die Suite prüfte alle fünf Szenarien, die exakten drei Cliplabels, beide Linien, Kategorien und Schwelle, Wiedergabe, Pause, Zeitleiste, Zeitsprünge, fehlende Werte, Padding, Provenienz und Layout. |
| Vier Stufen und sieben Erklärungen | Vollständiger Browser-Ablauf mit fünf Erst- und fünf Zweiturteilen. Kein Aufruf von Empfehlungen, Erklärungen oder vollständigen Szenario-JSONs im Ersturteilsblock. Die Freigabe wurde für alle fünf datenbezogenen und beide allgemeinen Fälle geprüft. Dateien mit fehlender oder veränderter Freigabe wurden abgewiesen. |
| Datenschutzprüfung | Dev und Build-Vorschau verweigerten Anfragen nach privaten Referenzdateien. Der Build und seine Text-Bundles wurden auf die privaten Daten geprüft. Das öffentliche Paket enthielt nur die vorgesehenen Daten. Antworten blieben im lokalen Browser und im expliziten Download. |
| Sitzungs-JSON | Export stimmt mit der gespeicherten Sitzung überein. Nach Browser-Neuladen erzeugt der erneute Download derselben Sitzung bytegleiches JSON. Neue Sitzungen erhalten eigene IDs und Zeitstempel. |
| Separater Chromium-Sichtdurchgang | Start über die dokumentierte Dev-URL. `DEMO-02` durchlief die Stufen `1,2,4,3,1`. Der Intervallsprung setzte Player und Anzeige auf 3 s. Bei 320/390 px waren Playersteuerung und Antwortformular innerhalb der vorgesehenen Bereiche. Die Screenshots stammen aus diesem Browserlauf und einer gleichwertigen Aufnahme des Ersturteils. |

Am 17. Dezember 2026 bestanden der CPU-Forward, der MRDF-Integrationstest, alle neun Datentests und die 22 Playwright-Tests. Der Produktionsbuild und die TypeScript-Prüfung liefen ebenfalls durch. Im separaten Checkout unter `/private/tmp` verhinderte zunächst eine zu breite Vite-Dateisperre den lokalen Start. Die Sperre bezieht sich jetzt auf den Referenzordner der Demo. Die Dateizugriffstests prüfen weiterhin, dass die Referenzdatei im Dev-Server und in der Build-Vorschau gesperrt bleibt.

[Testprotokoll Python](nachweise/python-tests.txt) · [Testprotokoll Playwright](nachweise/interface-tests.txt) · [Weitere Reproduktionsausgaben](nachweise/reproduktion.txt) · [Browser-Sichtprotokoll](nachweise/browser-sichtung.txt)

Die Testumgebung deckt diesen macOS-/Chromium-Stand ab. Ein zunächst im Audit offen gelassener Vorschau-Server blockierte den Start der Playwright-Vorschau. Nach dem Beenden dieses Servers bestand der vollständige Lauf. Weitere Browser, eine vollständige Barrierefreiheitsprüfung und empirisches Verständnis sind durch diese Nachweise nicht abgedeckt.
