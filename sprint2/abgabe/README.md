# Sprint 2 · Abgabezusammenstellung

## Ergebnis

MRDF-CE lässt sich mit Zufallsgewichten auf der CPU ausführen. Die lokale Webdemo zeigt das gemeinsame Clipurteil, separate Ton- und Bildurteile sowie einen synchronisierten Verlauf beider Hilfssignale. Die Studiendemo führt durch vier Unterstützungsstufen mit geprüften, vorab erzeugten Erklärungen in Stufe 3 und 4. Sie verwendet fünf simulierte Szenarien und ein gemeinsames achtsekündiges Testvideo.

| Unterlage | Inhalt |
| --- | --- |
| [Sprint-2-Bericht (PDF)](Sprint2_MRDF_Tim_Rummel.pdf) | Abgabedokument mit Ergebnissen, Screenshots und einem Link zum Quellcode. |
| [Technische Zusammenfassung](technische-zusammenfassung.md) | Kurzer Abgabetext zu MRDF, Datenfluss, beiden Visualisierungen, Erklärungen, KI-Unterstützung und Grenzen. |
| [Anforderungsabgleich](anforderungsabgleich.md) | Explizite Anforderungen mit Status und Belegen in Code, Tests oder Dokumentation. |
| [HCI- und UI-Prüfung](hci-pruefung.md) | Heuristiken, Befunde, Änderungen am Marker und am mobilen Player, Kontrast- und Bedienungsstichproben. |
| [Start und Tests](start-und-tests.md) | Reproduktionsbefehle und tatsächliche Testresultate, mit verlinkten Konsolenprotokollen. |
| [Sprint-2-README](../README.md) | Ausführliche technische Referenz für Installation, Initialisierung, Tensoren, Simulation und Erklärungserzeugung. |

## Screenshots

Tatsächliche Aufnahmen aus dem lokalen Chromium-Lauf. Die sichtbaren Urteile, Zeitreihen und Antworten sind Demo-Ausgaben bzw. automatisierte Testeingaben.

| Ansicht | Screenshot |
| --- | --- |
| Beide Visualisierungen, Abspielposition 0 s ohne Score | [Clipübersicht und Signalverlauf](screenshots/01-clipuebersicht-und-verlauf.png) |
| Erste Runde vor allen KI-Hinweisen | [Ersturteil](screenshots/02-ersturteil.png) |
| Stufe 1, Zweiturteil ohne KI | [Kontrollbedingung](screenshots/03-kontrollbedingung.png) |
| Stufe 2, KI-Klasse | [Binäre Empfehlung](screenshots/04-binaere-empfehlung.png) |
| Stufe 3, KI-Klasse und allgemeiner Text | [Allgemeine Erklärung](screenshots/05-allgemeine-erklaerung.png) |
| Stufe 4, datenbezogener Text und Visualisierungen, Sprung zu 3 s | [Desktop](screenshots/06-datenbezogene-erklaerung.png) · [Mobil, 390 px](screenshots/07-datenbezogene-erklaerung-mobil.png) |

Der PDF-Bericht ist für die Kursablage vorgesehen. Der [Sprint-2-Abgabestand auf GitHub](https://github.com/Timba771/MRDF/tree/sprint2-abgabe/sprint2) enthält Quellcode, Startanleitung und technische Nachweise.
