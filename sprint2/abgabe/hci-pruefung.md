# Sprint 2 · Heuristische HCI-Prüfung

Geprüft wurde die reguläre Benutzung der lokalen Demo in Chromium aus Sicht einer fachfremden Person. Grundlage waren Quellcode, eine Sichtprüfung der gerenderten Ansichten, Tastatur- und Zeitsprungtests und Stichproben zu Kontrast und Layout. Die Prüfung umfasst keine empirische Nutzerbeobachtung und keine vollständige WCAG-Konformitätsbewertung.

| Kriterium | Befund und Korrektur |
| --- | --- |
| **Systemstatus und Fehlervermeidung** | Die alte Markierung hatte einen gefüllten Kreis bei `t=0` und `y=1`. Das sah wie ein Wert aus, obwohl das Zeitfenster erst bei 1 s beginnt. Die Linie trägt jetzt unter der Skalenfläche ein Dreieck. Unter dem Diagramm steht „Abspielposition 0 s · Keine Werte an dieser Position“. Die Playwright-Assertions prüfen am Anfang das fehlende Datenziel und die Position des Dreiecks außerhalb der Skalenfläche. [Korrigierte Ansicht](screenshots/01-clipuebersicht-und-verlauf.png) · [Regressionstest](../interface/tests/interface.spec.ts#L109) |
| **Alltagssprache, klare Hierarchie, Konsistenz** | Im Prototyp klang „Gesamturteil“ allein wie eine Feststellung. Es heißt jetzt „KI-Gesamturteil“ mit „Echt“ oder „Manipuliert“. Diese Begriffe werden auch in der Studiendemo verwendet. Die beiden kleineren Karten heißen „Tonurteil“ und „Bildurteil“. Der eigene Fusionspfad wird direkt unter den Karten erläutert. [Clipübersicht](../interface/src/overview.tsx) |
| **Fehlinterpretationen vorbeugen** | Das Diagramm benennt den Datenursprung und den Wertebereich direkt am Chart. Die Grenze der Markierungen steht sichtbar daneben. Die aufklappbare Schwellenhilfe erläutert `0,70`, Lücken und die fehlende Wahrscheinlichkeitsaussage. Das einschlägige Label wechselt auf „CPU-Testsignale“, wenn eine technische Fixture geladen wird. Ein starker Ausschlag kann trotz Hinweisen als Beweis gelesen werden. Wie gut die Beschriftung das Missverständnis verhindert, ist offen. [Schwelle und Provenienz](../interface/src/chart.tsx) |
| **Bedienung erkennen können, Kontrolle behalten** | Der sichtbare Sprunghinweis erklärt Punkt und Intervall. Icons und Buttons steuern Wiedergabe, Pause und Ton. Linien können getrennt ein- und ausgeblendet werden. Beim Ausblenden bleiben die Intervallmarkierungen als Zusammenfassung beider Signale bestehen. Für Punkte gibt es Tastaturfokus, Pfeilnavigation und Eingabe/Leertaste. Die Intervallliste ist auch unabhängig von den kleinen Punkten bedienbar. [Umgesetzte Interaktionen](../interface/tests/interface.spec.ts) |
| **Unterscheidbarkeit und lesbare Schrift** | Ton nutzt eine durchgezogene Linie und Kreise. Bild nutzt eine gestrichelte Linie und Quadrate. Die drei Kategorien tragen unterschiedliche Muster und Text. Plus Jakarta Sans wird lokal eingebunden. Farbwerte wurden stichprobenartig rechnerisch geprüft. [CSS](../interface/src/styles.css) |
| **Mobile Darstellung und Zielflächen** | Bei 320 px war der Tonknopf im Player teilweise abgeschnitten. Eine auf die verfügbare Breite begrenzte Grid-Spalte behebt den Fehler. Bei 320 und 390 px lagen die Player- und Antwortsteuerung innerhalb der Karten. Die Stufe-4-Ansicht wird bei 390 px vertikal gescrollt. Berührungsflächen für einzelne Chartpunkte bleiben bei hoher Dichte klein, im Stichprobenpunkt rund 6,0 bzw. 6,7 px. Für den direkten Zeitsprung stehen größere Intervallknöpfe und die Playerleiste zur Verfügung. [Mobilansicht](screenshots/07-datenbezogene-erklaerung-mobil.png) · [Regressionstest](../interface/tests/interface.spec.ts#L216) |

## Kontraststichprobe

Gemessen wurde das WCAG-Kontrastverhältnis aus den CSS-Farbwerten mit je einem relevanten Hintergrund. Die Tabelle belegt die geprüften Farbkombinationen. Sie sagt nichts über weitere Zustände, Farbwahrnehmung oder die Erkennbarkeit aller Touchziele aus.

| Farbpaar | Verhältnis |
| --- | ---: |
| Grundtext / Weiß | 15,26:1 |
| Hilfetext / Weiß | 6,46:1 |
| KI-Gesamturteil / violetter Kartenhintergrund | 10,31:1 |
| Simulationskennzeichnung / Badge-Hintergrund | 7,99:1 |
| Achsentext / Weiß | 6,41:1 |
| Tonlinie / gemeinsame Markierungsgrundfarbe | 6,63:1 |
| Bildlinie / gemeinsame Markierungsgrundfarbe | 4,60:1 |
| Schwellenlinie / gemeinsame Markierungsgrundfarbe | 4,49:1 |
| Abspielmarkierung / gemeinsame Markierungsgrundfarbe | 12,91:1 |
| Fokusfarbe / Weiß | 5,36:1 |

Die Stichprobe erfüllt die als Orientierung verwendeten Mindestwerte für normalen Text (4,5:1) und relevante grafische Linien (3:1) in den ausgewiesenen Paaren. Weitere hier verwendete Orientierungspunkte sind Information zusätzlich zur Farbe, Tastaturfokus, Reflow und Zielflächen. [WCAG 2.2](https://www.w3.org/TR/WCAG22/) · [Nielsens Usability-Heuristiken](https://www.nngroup.com/articles/ten-usability-heuristics/)
