# Sprint 2 · Technische Zusammenfassung

## Umfang und Ergebnis

Sprint 2 umfasst den reproduzierbaren CPU-Lauf von MRDF-CE, die beiden freigegebenen Visualisierungen und eine lokale Demo der vier Unterstützungsstufen. Der CPU-Test verarbeitet Dummy-Eingaben mit Zufallsgewichten. Die Webdemo spielt ein synthetisches Testbild mit Sinuston und nutzt unabhängig davon fünf reproduzierbare, simulierte Szenarien. Damit lassen sich Modellanschlüsse, Anzeige und Ablauf technisch überprüfen.

## Modell und Initialisierungsbefund

Der CPU-Forward lief mit PyTorch `1.13.1`, Pillow `10.1.0`, `eval()` und `torch.no_grad()`. Bei `B=2` und `T=4` haben die drei Clip-Logitpaare die Form `[2, 2]`, die beiden vor der Projektion gemittelten Extraktorausgaben `[2, 768]`. Der Adapter beobachtet `project_audio` und `project_video` per Forward-Hook. Er wendet die vorhandenen linearen Hilfsklassifikatoren pro Position an und liefert je `[2, 4, 2]`. Das ist die in Sprint 2 geforderte Erweiterung des Original-Forwards. Das unmaskierte Mittel dieser Schritt-Logits entspricht den ursprünglichen Hilfslogits. Padding beeinflusst dieses Clip-Mittel. Die Visualisierung lässt ungültige Zeitschritte aus. [CPU-Nachweis](nachweise/python-tests.txt) · [Ausleseadapter](../visualization/mrdf.py)

Der Originalkonstruktor übergibt die Konfigurationsklasse. `deepcopy` gibt für die Klasse dasselbe Objekt zurück. Die Einstellung der Subencoder überschreibt damit die vorgesehene Fusionsschichtzahl von zwölf auf null. Die Originalvariante hat trotzdem begrenzten Zeitkontext durch Positionsfaltung und Video-Frontend. Änderungen an Audioindex 64 und Videoindex 66 wirkten im kontrollierten Test erst mit zwölf Schichten auf `m_logits`. Diese Variante wird allein im Diagnoseskript instanziiert. Der Originalbefund wurde am Basiscommit wiederholt. Aussagen zur Erkennungsqualität oder zum Verhalten eines trainierten Checkpoints lassen sich daraus nicht ableiten. [Ursache, Kontrollversuche und Padding](../README.md#diagnose-der-fusionsinitialisierung)

## Daten und Visualisierungen

| Ansicht | Daten und Transformation | Einordnung |
| --- | --- | --- |
| **Clipübersicht** | Die Anzeige liest die drei Klassen aus `clip_predictions`. Das simulierte KI-Gesamturteil entspricht in seiner Rolle `m_logits`. Ton- und Bildurteil entsprechen den separaten Hilfsausgaben. | Die Ansicht macht Übereinstimmungen und Abweichungen sichtbar. Der Fusionspfad verarbeitet eigene gemeinsame Merkmale. Aus Übereinstimmung folgt keine zusätzliche Sicherheit. |
| **Gemeinsamer Zeitverlauf** | Die simulierten Hilfslogits werden mit Zwei-Klassen-Softmax zu einem Signal auf `0–1` normiert. Die feste Schwelle `0,70` gilt für gültige Schritte. Muster und Text unterscheiden nur Ton, nur Bild und Überschneidung. | Die Markierungen können zum Wiederansehen anregen. Scores geben weder kalibrierte Wahrscheinlichkeiten noch forensische Evidenz an. Zeitbezüge gelten für das Demo-Raster. |

Das Schema speichert Provenienz, Masken, Logits und Millisekundenintervalle. Die Demo nutzt Seed `2602`, ein Video mit 25 Bildern pro Sekunde und 200-ms-Schritte. Der erste gültige Schritt beginnt bei 1 s. Player und Diagramm teilen `video.currentTime`. Sprünge setzen die Zeit auf den geprüften `start_ms`. Der Generator schreibt den privaten simulierten Referenzschlüssel in eine getrennte Datei, die der Frontend-Build nicht kopiert. Drei simulierte Empfehlungen stimmen mit ihrer Referenz überein. Je ein falsches „Echt“ bzw. „Manipuliert“ prüft den Umgang in beiden Richtungen. Die Fälle zeigen etwa ein auffälliges Bildsignal trotz unauffälligen Gesamturteils oder ein auffälliges Gesamturteil trotz zweier unauffälliger Clip-Hilfsurteile. Die 40 Prozent sind eine bewusste Auswahl der fünf Demo-Fälle. [Datenvertrag und Simulation](../README.md#versionierte-json-verträge) · [Browserbilder](README.md#screenshots)

## Erklärungen und Ablauf

Erst werden alle fünf Ersturteile gespeichert. Stufe 1 bleibt ohne Empfehlung, Stufe 2 zeigt die binäre Empfehlung, Stufe 3 zusätzlich den allgemeinen Text und Stufe 4 zusätzlich die datenbezogene Erklärung und beide Visualisierungen. Die Freigabe `demo-explanations-v1` enthält zwei allgemeine und fünf datenbezogene, lokal mit `qwen3.5:4b` in Ollama vorab erzeugte Datensätze. Stufe 3 erhält die binäre Empfehlung und Herkunft. Stufe 4 erhält auch Zeitreihen, Schwelle, Masken, Intervalle und dokumentierte Interpretationsgrenzen. Das LLM wählt in Stufe 4 eine geprüfte Einordnung. Die Oberfläche übernimmt Aussagen über Klassen und Zeiten aus dem validierten JSON. Der Browser prüft die Freigabeprüfsumme. Der Export erfasst tatsächlich gezeigte Unterstützung und die Versionen. [Erklärungskontrakt und Beispiele](../README.md#versionierte-llm-erklärungen)

## Grenzen der Demo

Die Ausgaben belegen die Form und Ausführbarkeit der Pipeline. Die Fixture-Empfehlungen und markierten Zeitabschnitte erlauben keine Aussage über echte Manipulationen oder über die Wirkung der Anzeige. Die Browser-Sichtprüfung war heuristisch. Kleine Einzelpunkte sind bei hoher Dichte auf schmalen Displays schwerer antippbar. Die lokalen Demo-URLs sind öffentlich innerhalb des Demo-Servers adressierbar. Der reguläre Ablauf blendet Hinweise erst nach allen Ersturteilen ein und liefert keine privaten Referenzlabels aus. Die Projektleitung gab an, den Zugang zu FakeAVCeleb beantragt zu haben. Eine Einreichungsbestätigung liegt in den geprüften Unterlagen nicht vor. Die Auswahl echter Studienclips folgt nach der Prüfung der offiziellen Metadaten. [HCI-Prüfung](hci-pruefung.md) · [Anforderungsstatus](anforderungsabgleich.md)

## KI-Unterstützung

Codex unterstützte Quellcodeanalyse, Umsetzung der Sprint-2-Test- und Frontendpfade, Prüfautomatisierung, Browseraufnahmen und Dokumentation. Für die Demo-Erklärungen wurde Ollama separat lokal eingesetzt. Zwei frühe Entwürfe mit fachlich unzulässigen Formulierungen gingen der geprüften, nach Version und Prüfsumme fixierten Fassung voraus. Der Autorengenerator verwendet geprüfte öffentliche Stimulusfelder. Teilnehmerantworten und private Referenzlabels werden nicht übergeben. [Prompts und Testnachweis](../README.md#versionierte-llm-erklärungen)
