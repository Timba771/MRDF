# Sprint 2 · MRDF-Demo und technische Nachweise

Die [Abgabezusammenstellung](abgabe/README.md) enthält den PDF-Bericht, den Anforderungsabgleich, HCI-Befunde, Startanleitungen, Testprotokolle und Screenshots.

| Stand | Kennung |
| --- | --- |
| React-/Vite-Interface | `1.2.0` laut [package.json](interface/package.json) |
| Studienexport | Schema `1.1.0` laut [protocol.ts](interface/src/study/protocol.ts) |
| Öffentliches Szenarioschema, Datensatz und Generator | Je `1.0.0`, Demo-Seed `2602` |
| Erklärungen | `demo-explanations-v1`, Prompts `general.de.v1` und `data-based.de.v1` |

Die CPU-Prüfung misst technische Werte mit Zufallsgewichten. Beide Webansichten und die Erklärungen nutzen vorbereitete simulierte Szenariowerte. Das Demo-MP4 ist ein Testbild mit Sinuston.

Am 9. Dezember 2026 lief `MRDF_CE()` mit der Initialisierung aus dem Repository, Zufallsgewichten und synthetischen Eingaben auf der CPU durch. Der Test prüft die fünf Rückgaben von `forward()` und die direkte Anwendung beider Hilfsklassifikatoren auf die projizierten Sequenzen. Basiscommit der Arbeitskopie war `8fe102e9abc59b218f752d2042c6b855a68e7c99`.

## Umgebung und Installation

Geprüfter Rechner war macOS 26.6.2 auf ARM64. Das Standard-`python3` ist CPython 3.13.7 mit PyTorch 2.9.0, NumPy 2.3.4 und Pillow 12.0.0. Für den Test wurde die vorhandene `.venv-mrdf38` mit CPython 3.8.20 wiederverwendet. Sie enthielt anfangs weder Projektpakete noch `pip`. `uv` 0.13.9 installiert die Pakete direkt in diese Umgebung.

Die Befehle laufen im Repository-Hauptverzeichnis. Falls `.venv-mrdf38` noch fehlt, erstellt `uv venv --python 3.8.20 .venv-mrdf38` die Umgebung. Beim Erstaufbau auf diesem Rechner wurden einige Pakete aus Quellen gebaut, darunter `lxml`. Dafür waren die Xcode Command Line Tools mit Apple Clang 15.0.0 bereits vorhanden.

```bash
uv pip install --python .venv-mrdf38/bin/python -r sprint2/requirements-cpu.txt
.venv-mrdf38/bin/python -B -m zipfile -e fairseq/fairseq.zip .venv-mrdf38/lib/python3.8/site-packages
.venv-mrdf38/bin/python -B -m sprint2.test_mrdf_ce_cpu
```

Die [CPU-Paketliste](requirements-cpu.txt) hält die 62 installierten PyPI-Pakete samt transitiven Versionen fest. Das mitgelieferte Fairseq `1.0.0a0` ist ein zusätzlicher Schritt. Es wird aus dem Repository-Archiv in die virtuelle Umgebung entpackt, damit der Import genau den mitgelieferten `TransformerEncoder` verwendet. Der SHA-256-Wert des Archivs lautet `dac98d9101e5fa457a6e9ab5f810c6f888216a98cfef4c871d68d5c270466816`. Für den Forward genügte der entpackte Fairseq-Quellcode. In einer zweiten, frisch angelegten virtuellen Umgebung wurden alle 62 Pins aus dem lokalen `uv`-Cache installiert, Fairseq erneut entpackt und der CPU-Test mit denselben Ausgaben und Exitcode `0` wiederholt.

| Paketentscheidung | Grund |
| --- | --- |
| PyTorch `1.13.1`, Lightning `1.7.7`, TorchMetrics `0.11.4`, Torchvision `0.14.1`, NumPy `1.23.0` | Die Versionen entsprechen den Hauptanforderungen des Repositories. `uv` akzeptiert die alte Lightning-Abhängigkeitsangabe `torch (>=1.9.*)` mit einer Warnung und normalisiert sie zu `torch (>=1.9)`. [PyTorch-Installationsmatrix](https://pytorch.org/get-started/previous-versions/#v1131) |
| Pillow `10.1.0` | `requirements.txt` verlangte gleichzeitig `9.4.0` und `10.1.0`. Der neuere der zwei vorhandenen Pins bleibt bestehen. Für Python 3.8 auf ARM64 gibt es ein passendes Wheel. `PIL.Image` wird beim Import der AV-HuBERT-Hilfsfunktionen geladen. Ein separater Test mit `Image.resize` und `torchvision.transforms.ToTensor` ergab `[3, 20, 20]`. [Pillow-Release auf PyPI](https://pypi.org/project/pillow/10.1.0/#files) |
| Hydra `1.3.2`, OmegaConf `2.3.0` | Die installierten Hydra-Metadaten verlangen `omegaconf>=2.2,<2.4`. Der globale Pin `2.1.1` erfüllt diesen Bereich nicht. |
| SciPy `1.10.1` | AV-HuBERT importiert `scipy.io.wavfile` bereits beim Laden seiner Dataset-Klasse. `1.10.1` unterstützt Python 3.8. Der globale Pin `1.11.4` setzt Python 3.9 oder höher voraus. [SciPy 1.10.1](https://pypi.org/project/scipy/1.10.1/), [SciPy 1.11.4](https://pypi.org/project/scipy/1.11.4/) |
| `lxml==5.3.2` | Der erste Installationsversuch wählte `lxml==6.2.1` als Abhängigkeit von SacreBLEU. Dessen Quellbuild brach mit `Cython requires Python 3.9+` ab. `5.3.2` ließ sich lokal unter Python 3.8 bauen. |
| `six==1.17.0` | Beim ersten Import fehlte `six`. PyTorch `1.13.1` importiert `six.moves` aus `torch.utils.tensorboard.summary`, und Lightning lädt dieses Modul bereits beim Import. |

Die CPU-Paketliste deckt den geprüften Pfad ab. Die allgemeine `requirements.txt` umfasst weitere Trainings- und Plattformabhängigkeiten und wurde ausschließlich beim Pillow-Pin bearbeitet. Der erste Netzwerkzugriff aus der Sandbox scheiterte bei der DNS-Auflösung von PyPI. Der Download gelang mit freigegebenem Netzwerkzugriff. `uv pip check` meldete `torch` und `grpcio` wegen der x86_64-Tags in deren internen `WHEEL`-Metadaten als plattformfremd. Der Cache enthält die ARM64- bzw. Universal2-Wheels. `file` bestätigte ARM64-Slices in beiden nativen Erweiterungen, beide Pakete ließen sich importieren und PyTorch führte den CPU-Test aus.

## Initialisierung und Änderungen am Originalcode

`MRDF_CE()` erzeugt den AV-HuBERT-Teil und die Klassifikatoren direkt. Im Original ist `resnet_weights=None`, wodurch der ResNet-Konstruktor den Ladezweig überspringt. Das [Testskript](test_mrdf_ce_cpu.py) verwendet diesen Konstruktor mit seinen Standardargumenten, setzt den Zufallsseed auf `0` und die Anzahl der PyTorch-CPU-Threads auf `1`. `eval()` schaltet unter anderem Dropout ab und verwendet bei BatchNorm die laufenden Statistiken. `torch.no_grad()` umfasst den Forward und beide direkten Klassifikatoraufrufe. Der Test prüft CPU-Platzierung, Formen, Datentypen, endliche Werte und `requires_grad=False`.

Nach der Installation von `six` brach der Start ohne Argument mit `ModuleNotFoundError: No module named 'hubert_pretraining'` ab. Drei AV-HuBERT-Dateien wählten ihre Imports bisher anhand der Zahl der Kommandozeilenargumente. Sie prüfen jetzt `__package__` und verwenden relative Imports, wenn MRDF sie als Paket lädt. Der Vergleichslauf mit einem zusätzlichen Argument benutzte vor der Änderung bereits diese relativen Imports. Er lieferte dieselben Tensorformen und bestand dieselben Assertions wie der korrigierte Start ohne Argument. [Hubert](../model/avhubert/hubert.py#L28), [Hubert-Pretraining](../model/avhubert/hubert_pretraining.py#L24), [Hubert-Dataset](../model/avhubert/hubert_dataset.py#L23)

## Eingaben und gemessene Ausgaben

`B=2` bezeichnet zwei Clips und `T=4` vier gemeinsame Zeitschritte. Video hat drei RGB-Kanäle und die im FakeAVCeleb-Loader verwendete Ausschnittgröße `100 × 100`. Audio besteht aus 104 Filterbankmerkmalen je Schritt, entsprechend der Stapelung von vier mal 26 Merkmalen. Die boolesche Padding-Maske markiert den letzten Schritt des zweiten Clips mit `True`. Dieser Schritt wird in den beiden Eingaben mit Nullen gefüllt. [Video- und Audioaufbereitung](../dataset/fakeavceleb.py#L50), [Batchaufbereitung](../dataset/fakeavceleb.py#L282)

```text
104 768
512 768
PyTorch 1.13.1, device=cpu, seed=0, eval=True
fusion_encoder_hubert.layers: 0
video: [2, 3, 4, 100, 100] (torch.float32, cpu)
audio: [2, 104, 4] (torch.float32, cpu)
padding_mask: [2, 4] (torch.bool, cpu)
padding_mask values: [[False, False, False, False], [False, False, False, True]]
m_logits: [2, 2] (torch.float32, cpu)
v_cross_embeds: [2, 768] (torch.float32, cpu)
a_cross_embeds: [2, 768] (torch.float32, cpu)
v_embeds: [2, 2] (torch.float32, cpu)
a_embeds: [2, 2] (torch.float32, cpu)
project_audio: [2, 4, 768] (torch.float32, cpu)
audio_classifier(sequence): [2, 4, 2] (torch.float32, cpu)
audio: mean of step logits matches clip logits
project_video: [2, 4, 768] (torch.float32, cpu)
video_classifier(sequence): [2, 4, 2] (torch.float32, cpu)
video: mean of step logits matches clip logits
PASS: CPU forward and both sequence classifier checks
```

Die ersten beiden Zeilen stammen aus `SubModel.__init__` und geben die Eingangs- und Projektionsbreite der beiden Extraktoren aus. `m_logits` enthält die zwei gemeinsamen Clip-Logits. `v_cross_embeds` und `a_cross_embeds` sind die zeitlich gemittelten Extraktormerkmale vor der separaten Projektion. `v_embeds` und `a_embeds` enthalten trotz ihres Namens die beiden Clip-Logits des Video- bzw. Audiozweigs. [Forward und Rückgabereihenfolge](../model/mrdf_ce.py#L101)

## Was der direkte Klassifikatortest prüft

Das Skript liest mit temporären Forward-Hooks die tatsächlichen Ausgaben von `project_audio` und `project_video` desselben Durchlaufs ab. Ein Hook beobachtet die Ausgabe einer Schicht. Hier greift er weder in die Berechnung ein noch ersetzt er eine Ausgabe. Die abgelesenen Tensoren haben je `[B, T, 768]`. Jeder Hilfsklassifikator enthält eine `Linear(768, 2)`-Schicht. Sie verarbeitet die letzte Achse unabhängig für jeden Clip und Zeitschritt. So entstehen mit denselben Modellgewichten je `[B, T, 2]`.

Der reguläre Forward mittelt erst über alle `T` Schritte und klassifiziert auf Clip-Ebene. Bei einer linearen Schicht mit Bias kann man die Reihenfolge vertauschen. Das Skript bestätigt für beide Modalitäten mit `assert_close`, dass der Mittelwert der Schritt-Logits mit den Clip-Logits übereinstimmt (`rtol=1e-5`, `atol=1e-6`). Der Vergleich schließt den gepaddeten Schritt ein, weil der Original-Forward seine Hilfszweige unmaskiert mittelt und die Padding-Maske an den Fusionsencoder gibt. Der Test prüft die technische Anwendbarkeit der Köpfe. Die Logits stammen aus Zufallsgewichten und liefern keine Aussage zur Erkennungsqualität oder zeitlichen Lokalisierung einer Manipulation. [Hilfsklassifikatoren](../model/mrdf_ce.py#L71), [Zeitmittel und Maskenübergabe](../model/mrdf_ce.py#L117)

## Diagnose der Fusionsinitialisierung

### Ursache und Vergleich mit dem Basiscommit

`MRDF_CE.__init__` übergibt `cfg=hubert.AVHubertConfig`, also das Klassenobjekt. `AVHubertModel.__init__` ruft `sub_cfg = deepcopy(cfg)` auf und setzt `sub_cfg.encoder_layers = sub_cfg.sub_encoder_layers` für die beiden Modalitätsextraktoren. Bei einer Klasse gibt `deepcopy` dasselbe Objekt zurück. Die Zuweisung setzt daher auch `cfg.encoder_layers` auf `0`, bevor der spätere Aufruf `self.encoder = TransformerEncoder(cfg)` die Fusionsschichten anlegt. Die Defaultwerte `12` für die Fusion und `0` für die Modalitätsextraktoren sind im Quellcode getrennt definiert. Bei `cfg=hubert.AVHubertConfig()` ist `sub_cfg` dagegen eine unabhängige Instanz. [MRDF-CE-Konstruktor](../model/mrdf_ce.py#L38), [Fusionsstandard](../model/avhubert/hubert.py#L76), [Modalitätsstandard](../model/avhubert/hubert.py#L253), [Kopie und Zuweisung](../model/avhubert/hubert.py#L349), [Fusionskonstruktor](../model/avhubert/hubert.py#L400)

| Wert | Original vor → nach Initialisierung | Korrigiert vor → nach Initialisierung |
| --- | --- | --- |
| Übergebenes `cfg` | Klasse | Instanz |
| `deepcopy(cfg) is cfg` | `True` | `False` |
| `AVHubertConfig.encoder_layers` | `12` → `0` | `12` → `12` |
| `cfg.encoder_layers` | `12` → `0` | `12` → `12` |
| `cfg.sub_encoder_layers` | `0` → `0` | `0` → `0` |
| `AVHubertConfig().encoder_layers` bei jeweils neuer Instanz | `12` → `12` | `12` → `12` |
| `sub_cfg.encoder_layers` direkt nach Kopie → nach Zuweisung, aus dem Code | `12` → `0` | `12` → `0` |
| Instanziierte Schichten für Audio / Video / Fusion | `0 / 0 / 0` | `0 / 0 / 12` |

Die entscheidenden Zeilen stehen bereits in `8fe102e9abc59b218f752d2042c6b855a68e7c99`. Der Diff zur Arbeitskopie zeigt in `model/mrdf_ce.py` für diesen Pfad nur Kommentare und in `model/avhubert/hubert.py` nur die geänderte Auswahl des Importpfads. Das Fairseq-Archiv ist identisch. Ein zusätzlicher CPU-Lauf mit unveränderten `model/`- und `src/`-Dateien direkt aus `git archive` bestand alle Original-Assertions. Sein stdout war bytegleich mit dem Originalmodus in der Arbeitskopie. Der Fehler war damit bereits im Basiscommit des MRDF-Repositories vorhanden.

### Vergleich ausführen

Für diese Untersuchung kamen [das Diagnoseskript](test_mrdf_ce_initialization.py) und dieser Protokollabschnitt hinzu. Die Korrektur ist im Skript auf `--variant corrected` begrenzt. Es übergibt beim regulären `MRDF_CE()`-Aufruf vorübergehend eine Konfigurationsinstanz an den echten AV-HuBERT-Konstruktor. MRDF, AV-HuBERT und Fairseq werden in diesem Schritt ohne Änderungen an ihren Quelldateien ausgeführt.

```bash
.venv-mrdf38/bin/python -B -m sprint2.test_mrdf_ce_initialization --variant original
.venv-mrdf38/bin/python -B -m sprint2.test_mrdf_ce_initialization --variant corrected
```

Beide Läufe verwenden eigene Prozesse, CPU, `eval()` und `torch.no_grad()`. Um trotz der zusätzlichen Zufallsziehungen bei zwölf Schichten dieselben gemeinsamen Gewichte zu verwenden, kopiert der korrigierte Test die 325 gemeinsamen Einträge einer mit Seed `0` frisch initialisierten Originalinstanz im Speicher. Die zusätzlichen Schichten behalten ihre Zufallsinitialisierung. Beim Kopieren fehlten ausschließlich 384 Einträge der zusätzlichen Transformer-Schichten, einschließlich der Schlüssel unter dem zweiten Namen `fusion_encoder_hubert.layers` für dieselben Module. Der Test arbeitet ohne Checkpoint-Dateien. Die Eingaben entstehen separat mit Seed `1`. Alle Ausgaben sind **technische Testwerte mit Zufallsgewichten**.

Der Vergleichslauf mit dem Basiscommit lässt sich aus dem Repository-Hauptverzeichnis wiederholen. Die Option `--variant original` sorgt zugleich dafür, dass der alte Code seine relativen Paketimporte verwendet.

```bash
mrdf_root="$PWD"
mrdf_base="$(mktemp -d)"
git archive 8fe102e9abc59b218f752d2042c6b855a68e7c99 model src | tar -xf - -C "$mrdf_base"
mkdir "$mrdf_base/sprint2"
cp sprint2/test_mrdf_ce_initialization.py "$mrdf_base/sprint2/"
(
  cd "$mrdf_base"
  "$mrdf_root/.venv-mrdf38/bin/python" -B -m sprint2.test_mrdf_ce_initialization --variant original
)
```

### Können spätere Schritte Position 0 beeinflussen?

Auch bei null Schichten nimmt `fusion_encoder_hubert` eine Sequenz entgegen und gibt eine Sequenz gleicher Form zurück. Fairseq setzt gepaddete Encoder-Eingaben auf null, addiert die Ausgabe seiner Positionsfaltung und normalisiert über die Merkmalsachse. Erst danach folgt die Schleife über die Transformer-Schichten. Bei null Schichten bleibt diese Schleife leer. `mm_classifier` verwendet in beiden Varianten ausschließlich den resultierenden Vektor an Position `0`. Die Fusionslogits können daher ohne Self-Attention zeitlichen Kontext enthalten, soweit die Faltungen ihn in Position `0` tragen. [Fusion in MRDF-CE](../model/mrdf_ce.py#L119), [Fairseq-Encoder im mitgelieferten Archiv](../fairseq/fairseq.zip)

- **Audio.** Der Audioextraktor projiziert jeden Schritt einzeln. Die Positionsfaltung hat Kernelgröße `128`, Padding `64` und Stride `1`. `SamePad` entfernt bei gerader Kernelgröße den letzten Ausgabeschritt. Für Ausgabeindex `0` reicht das Fenster damit bis Eingabeindex `63` einschließlich.
- **Video.** Die vorgelagerte 3D-Faltung hat zeitliche Kernelgröße `5`, Padding `2` und Stride `1`. Sie mischt jeweils bis zu zwei Frames links und rechts. Pooling und der nachgelagerte 2D-ResNet verarbeiten die Zeitpositionen einzeln. Die Positionsfaltung erreicht über das Videomerkmal an Index `63` deshalb noch den Rohframe an Index `65`.
- **Zwölf Schichten.** Die Self-Attention erhält die Padding-Maske für die Schlüssel und kann an Position `0` auch auf weiter entfernte gültige Positionen zugreifen. [Extraktoren](../model/avhubert/hubert.py#L317), [3D-Frontend und 2D-ResNet](../model/avhubert/resnet.py#L132), [Positionsfaltung-Konfiguration](../model/avhubert/hubert.py#L221)

Der Test verwendet `B=1`, `T=68`, Video `[1, 3, 68, 16, 16]` und Audio `[1, 104, 68]`. Alle Zeitpositionen sind gültig. Für jede Zeile addiert das Skript `3.0` an genau einem Index in einer Modalität und vergleicht mit denselben unveränderten Eingaben. `Δ` ist der maximale absolute Unterschied über die Komponenten des jeweils betrachteten Tensors. Die Assertions behandeln `Δ > 1e-6` als Änderung.

| Geänderter Eingabeindex | Δ Extraktor an Position 0, beide Varianten | Δ Fusion an Position 0, 0 Schichten | Δ `m_logits`, 0 Schichten | Δ Fusion an Position 0, 12 Schichten | Δ `m_logits`, 12 Schichten |
| --- | ---: | ---: | ---: | ---: | ---: |
| Audio `2` | `0` | `1.853633e-01` | `2.672821e-03` | `9.382482e-02` | `7.852182e-03` |
| Audio `63` | `0` | `9.094852e-02` | `3.855050e-03` | `8.278352e-02` | `8.407310e-03` |
| Audio `64` | `0` | `0` | `0` | `6.307298e-02` | `1.657754e-03` |
| Video `2` | `6.822257e-01` | `1.033884e+00` | `1.427918e-01` | `9.246541e-01` | `8.456770e-02` |
| Video `3` | `0` | `4.919630e-02` | `4.678607e-03` | `5.409801e-02` | `7.673502e-03` |
| Video `65` | `0` | `2.509308e-02` | `2.102569e-03` | `4.580712e-02` | `7.253826e-03` |
| Video `66` | `0` | `0` | `0` | `3.881943e-02` | `4.097015e-03` |

Video `2` verändert bereits die Extraktorausgabe an Position `0`. Video `3` beeinflusst Position `0` erst in der Fusion. Audio `64` und Video `66` liegen jeweils einen Schritt außerhalb des Faltungsfensters bis Position `0`. Für beide Änderungen reagierten Fusionsvektor und Clip-Logits erst mit zwölf Schichten.

### Wie Padding die Hilfsklassifikatoren beeinflusst

Für diesen Test hat der Clip sechs Schritte. Schritt `5` enthält zunächst Nullen und ist mit `True` maskiert. Die Maske wird erst an den Fusionsencoder übergeben. Im regulären Forward mitteln `project_audio` und `project_video` über alle Schritte, bevor die Hilfsklassifikatoren aufgerufen werden. Entsprechend beobachtet der Test Folgendes. [Pooling und Maskenübergabe](../model/mrdf_ce.py#L117)

| Kontrollierter Vergleich | Δ Hilfslogits, beide Varianten | Δ `m_logits`, 0 Schichten | Δ `m_logits`, 12 Schichten |
| --- | --- | ---: | ---: |
| Nur Maske von `False` auf `True`, gleiche Eingaben | Audio `0`, Video `0` | `6.848693e-03` | `5.044529e-02` |
| Nur Audio-Werte an maskiertem Schritt `5` von `0` auf `3` | Audio `8.279484e-02` | `0` | `0` |
| Nur Video-Werte an maskiertem Schritt `5` von `0` auf `3` | Video `4.299183e-02` | `7.603168e-04` | `3.006047e-02` |
| Mittel aller Schritt-Logits gegenüber dem Mittel der gültigen Schritte bei Nullpadding | Audio `4.191392e-02`, Video `7.533669e-03` | — | — |

Das Mittel aller Schritt-Logits stimmt in beiden Varianten mit den regulären Hilfslogits überein. Das Mittel nur über gültige Positionen weicht bereits bei Nullpadding ab. Bei geändertem Inhalt an Schritt `5` ist der maximale Unterschied der Projektionen an gültigen Positionen für Audio `0`. Für Video beträgt er `1.409027e+00` und betrifft die gültigen Schritte `3` und `4`. Die zeitliche 3D-Faltung überträgt den Einfluss des Padding-Inhalts auf diese Nachbarframes, bevor die Fusion die maskierte Position auf null setzt. Dadurch ändern sich im Videofall auch die Fusionslogits trotz gesetzter Maske.

### Bedeutung für das Projekt

Beide Diagnosevarianten, der Vergleichslauf am Basiscommit und der ursprüngliche CPU-Formtest endeten mit Exitcode `0`. Gleiche Ausgabeformen allein reichen zur Prüfung der Architektur nicht aus. In der Basisvariante kann `m_logits` bei längeren Clips unabhängig von Änderungen im Bereich hinter dem Faltungsfenster bleiben. Mit zwölf Schichten ist dieser Bereich für Position `0` erreichbar. Der kontrollierte Test sagt nichts darüber aus, welche Positionen ein trainiertes Modell für seine Entscheidung tatsächlich nutzt. Ein Checkpoint aus einem Training mit null Schichten hätte keine Gewichte für die zusätzlichen Transformer-Schichten. Welche Architektur ein konkreter Checkpoint verwendet, wurde hier nicht geprüft.

## Datenpipeline für Zeitverlauf und Klassifikationsvergleich

Die [Beispieldaten](visualization/examples/public/) sind vollständig simuliert. Sie versorgen den Zeitverlauf mit Audio- und Video-Scores sowie den Klassifikationsvergleich mit drei Clip-Urteilen. Das [gemeinsame Demo-MP4](visualization/examples/public/media/demo-timing.mp4) zeigt ein synthetisches Testmuster mit einem leisen Sinuston. Es dient der Zeitprüfung. Die Szenariowerte werden unabhängig von seinem Inhalt erzeugt.

### MRDF-Auslesung und bewusste Erweiterung

| Ausgabe | Form | Bedeutung |
| --- | --- | --- |
| `m_logits` | `[B, 2]` | Multimodales Clip-Urteil. Nach der Fusionsprojektion und dem Fusionsencoder erhält `mm_classifier` den Vektor an Position `0`. |
| `a_embeds`, `v_embeds` am Ende von `forward()` | je `[B, 2]` | Audio- und Video-Clip-Logits nach unmaskiertem Mittel der separat projizierten Merkmale. |
| `audio_classifier(a_features)`, `video_classifier(v_features)` nach den jeweiligen Projektionen | je `[B, T, 2]` | Neue Auslesung. Die Heads werden direkt auf `[B, T, 768]` angewendet und erzeugen je zwei Logits pro Schritt. |

Der [Ausleseadapter](visualization/mrdf.py) beobachtet die beiden Projektionen mit temporären Hooks während des regulären `forward()`. Danach wendet er die bestehenden linearen Heads unter `torch.no_grad()` auf die beobachteten Sequenzen an. Diese Anwendung pro Schritt ist die bewusste Abweichung vom Original. Das Original mittelt zuerst und klassifiziert auf Clip-Ebene. Die Architektur, der Fünfer-Rückgabevertrag und die vom Aufrufer übergebene Fusionsmaske bleiben beim Auslesen dieselben. Im Adaptertest hat der Original-Fusionsencoder `0` Transformer-Schichten und weiterhin seine [Positionsfaltung](#können-spätere-schritte-position-0-beeinflussen). Die Schritt-Logits bleiben auch mit derselben linearen Schicht eine neue Auslesung ohne separat trainierte Zeitklassifikation. [Original-Forward](../model/mrdf_ce.py#L101)

Für `L(x) = Wx + b` gilt `mean_t L(x_t) = L(mean_t x_t)`, wenn beide Seiten dieselben projizierten Merkmale und alle `T` Schritte verwenden. Die Pipeline prüft diese Gleichheit für beide Hilfszweige innerhalb numerischer Toleranz. Der Fusionspfad hat eigene Merkmale und einen eigenen Klassifikator. `m_logits` wird separat übernommen, und die Simulation legt dafür einen separaten Wert fest.

### Versionierte JSON-Verträge

Ein öffentliches JSON pro Szenario entspricht [clip.schema.json](visualization/clip.schema.json), Schema-Version `1.0.0` nach JSON Schema Draft 2020-12. [data.py](visualization/data.py) berechnet und prüft zusätzliche Beziehungen zwischen Feldern, etwa dass Zeitpositionen zum Raster und Rohlogits zum Clip-Mittel passen. [JSON Schema Draft 2020-12](https://json-schema.org/draft/2020-12)

| Feld | Inhalt |
| --- | --- |
| `scenario_id`, `video` | Neutrale Szenario-ID und Medien-ID mit relativem Dateipfad `file_ref`, Dauer in Millisekunden, rationaler Bildrate und optionaler Framezahl. Mehrere Szenarien können dieselbe Medien-ID verwenden. |
| `timebase` | Zeitbasis und Zuschnittstart vor dem Zuordnen der Modellindizes. `demo_cfr_grid_v1` verwendet ein festes Frame-Raster. `explicit_timestamps_v1` akzeptiert zugelieferte Zeitintervalle, auch ohne bekannte Bildrate. |
| `modalities.audio`, `modalities.video` | Je eine `valid_mask` und `T` Schritte. `model_step_index` ist der nullbasierte Tensorindex. Gültige Schritte tragen `timing` mit `source_step_index`, `frame_index` soweit bekannt sowie `[start_ms, end_ms)`. Jeder Schritt enthält Rohlogits in der Reihenfolge `[fake, real]`. |
| `clip_predictions` | Rohlogits, Fake-Score und Klassenlabel für `audio`, `video` und `multimodal`. Die Empfehlung für die spätere Entscheidung ist das angezeigte multimodale Label. |
| `anomaly` | Schwelle, Gesamtkennzeichnung und Zeitintervalle mit ihrer jeweiligen Modalitätsabdeckung. `summary=both` bedeutet, dass beide Modalitäten irgendwo auffällig sind. `has_simultaneous_anomaly` kennzeichnet eine echte zeitliche Überschneidung. |
| `provenance` | Datensatz-ID und -Version, Generatorname, Version und Seed, Datentyp und Herkunft der Logits. `simulated_study` steht für simulierte Werte bei `fusion_transformer_layers=null`. `technical_test` steht hier für Testausgaben von MRDF mit Zufallsgewichten und dokumentierter Schichtzahl. |

`valid_mask=true` bezeichnet einen gültigen Schritt in der jeweiligen Modalität. Das ist die Gegenrichtung zur booleschen Fusionsmaske in MRDF, bei der `True` Padding bedeutet. Padding bleibt als Tensorposition mit Rohlogits erhalten, da das reguläre Clip-Mittel alle `T` Schritte nutzt. `timing` und `fake_score` sind für Padding `null`; diese Schritte gehen weder in Zeitintervalle noch in die Auffälligkeitsbewertung ein. Das Intervallfeld `available_modalities` unterscheidet etwa „Video ohne Auffälligkeit bei fehlendem Audio“ von „beide Modalitäten ohne Auffälligkeit“. Eine Zeitlücke zwischen erfassten Intervallen trägt `unobserved`.

Die simulierten Referenzlabels und die Korrektheit der Empfehlung stehen ausschließlich in [examples/private/reliance.json](visualization/examples/private/reliance.json) nach [reliance.schema.json](visualization/reliance.schema.json). Für eine Auswertung werden `scenario_id`, Datensatzversion, Generatorversion und Seed zusammen mit dem tatsächlich angezeigten Label protokolliert. Für die Demo ist nur `examples/public/` als Stimulusquelle zur Auslieferung vorgesehen. Die private Datei und der Generator mit seinen Fallregeln gehören in die Arbeitsumgebung für Erstellung und Auswertung.

### Regeln und Beispiele der Simulation

`fake_score = softmax([logit_fake, logit_real])[0] = 1 / (1 + exp(-(logit_fake - logit_real)))`. Das Clip-Label ist der Index des größten Rohlogits. Bei Gleichstand liefert `argmax` den ersten Index, also `fake`. Ein **gültiger** Schritt ist bei `fake_score >= 0.70` auffällig. Diese feste Demo-Schwelle ist von der Clip-Klassifikation getrennt. Sie wurde weder kalibriert noch aus realen Detektorleistungen abgeleitet.

[generate.py](visualization/generate.py) verwendet `random.Random(seed)`. Für jeden gültigen Schritt ist der simulierte Logit-Abstand `d = logit_fake − logit_real` im unauffälligen Bereich `−1.3` und im Auffälligkeitsfenster `+2.6`, jeweils mit gleichverteiltem Zufallsterm in `[-0.2, 0.2]`. Der gemeinsame Offset `c` liegt in `[-0.35, 0.35]`. Das Paar `[c + d/2, c − d/2]` wird auf sechs Dezimalstellen gerundet und ist mit einer linearen Abbildung aus einem Merkmalsvektor vereinbar. Padding-Logits `[0, 0]` sind eine Simulationsannahme. Die Hilfslogits je Clip sind komponentenweise Mittelwerte aller 28 Rohpaare. Für das multimodale Paar legt der Generator pro Szenario einen eigenen Logit-Abstand fest. Ob die Empfehlung in der Simulation richtig ist, entscheidet erst der Vergleich mit dem separat zugewiesenen Referenzlabel.

| Simuliertes Beispiel | Auffällige Medienintervalle in Sekunden | Audio / Video / Gesamt |
| --- | --- | --- |
| [demo-01](visualization/examples/public/demo-01.json) | Keine | Real / Real / Real |
| [demo-02](visualization/examples/public/demo-02.json) | Audio `[2.0, 4.6)` | Fake / Real / Fake |
| [demo-03](visualization/examples/public/demo-03.json) | Video `[3.0, 3.8)` | Real / Real / Real |
| [demo-04](visualization/examples/public/demo-04.json) | Audio `[1.8, 4.6)`, Video `[3.0, 5.8)`, gleichzeitig `[3.0, 4.6)` | Fake / Fake / Fake |
| [demo-05](visualization/examples/public/demo-05.json) | Audio `[1.4, 2.8)`, Video `[3.6, 5.0)`, ohne Überschneidung | Real / Real / Fake |

Das Set enthält drei richtige und zwei bewusst falsche simulierte Empfehlungen. Darunter sind ein falsches Real-Urteil und ein falsches Fake-Urteil. `demo-03` zeigt, dass eine lokale Überschreitung der Demo-Schwelle und ein Clip-Label `real` gleichzeitig möglich sind.

### Zeitbasis und Übergabe an Interface und Erklärungen

**Grenze des Originalcodes.** Der Videoloader liest mit OpenCV Bilder in Dekodierreihenfolge und speichert keine Frame-Zeitstempel. Größenänderung und Bildausschnitt sind räumlich. Die 16-kHz-Audiospur läuft durch `logfbank`. In der installierten Version sind `25 ms` Fenster, `10 ms` Hop und `26` Filter die Defaults. Vier aufeinanderfolgende Fenster ergeben `104` Merkmale pro Audiostapel, mit nominal `40 ms` Startabstand und rund `55 ms` Abdeckung ohne Berücksichtigung von Präemphase und Randpadding. Der Code füllt Audiostapel auf oder kürzt sie auf Videolänge. Im Batch können Sequenzen weiter zugeschnitten werden. `audio_starts` wird intern weitergereicht, aber nicht mit Frame-Zeiten oder separaten Masken exportiert. Bei Audio, das schon vor der Batchbildung aufgefüllt wurde, kann der spätere gemeinsame Batchmaskenwert von der tatsächlichen Audioabdeckung abweichen. Aus der Gleichheit der Tensorlängen folgt keine belegte zeitliche Registrierung der Quellmedien. [Videodekodierung](../model/avhubert/utils.py#L38), [Filterbank-Stapel und Längenanpassung](../dataset/fakeavceleb.py#L118), [Zuschnitt und Batch-Maske](../dataset/fakeavceleb.py#L226)

**Demo-Raster.** Das MP4 hat `8 000 ms`, `25/1` Frames pro Sekunde und `200` Frames. Ein Demoschritt umfasst fünf Frames bzw. `200 ms`. Für Modellindex `i` gilt `source_step_index = 5 + i` und `frame_index = 5 × source_step_index`. Der Anfang ist `frame_index × 40 ms`; das Ende liegt am folgenden Rasterpunkt, höchstens bei der Videodauer. Die Zeit bezieht sich auf die vollständige Mediendatei. Modellindex `0` weist deshalb auf `1 000 ms`. Audio verwendet für die Demo dasselbe Intervallraster ohne Annahme eines echten Filterbankfensters. Von 28 Positionen sind 25 für Audio und 26 für Video gültig. Für eine spätere Messung mit echten Medien müssen die verfügbaren Frame-Zeitstempel, Audiofenster, Zuschnittstarts und Masken vor der Serialisierung gesichert und über `explicit_timestamps_v1` übergeben werden.

**Interface.** Der Player löst `video.file_ref` relativ zur URL der öffentlichen JSON-Datei auf. Für die mitlaufende Markierung wird `video.currentTime * 1000` mit den Halbintervallen `start_ms <= t < end_ms` verglichen. Ein Klick auf einen gültigen Punkt setzt `video.currentTime = start_ms / 1000`. Die Zeitansicht verwendet die Masken je Modalität und zeigt für Zeiten ohne gültigen Schritt eine Lücke. Die Vergleichsansicht liest die drei `clip_predictions` direkt. Die [datenbasierte Erklärung](#versionierte-llm-erklärungen) nutzt dieselben öffentlichen Daten. Damit kann sie beispielsweise das zeitliche Zusammentreffen im simulierten `demo-04` einordnen. Die Zeitfenster und Scores belegen im Demo-Material weder eine tatsächliche Manipulation noch deren Ursache.

### Reproduzieren und prüfen

Aus dem Repository-Hauptverzeichnis. Der Generator benötigt nur die Python-Standardbibliothek. Bei einem anderen Ausgabeverzeichnis kopiert er das mitgelieferte MP4 in die passende relative Position.

```bash
python3 -B -m sprint2.visualization.generate --seed 2602
python3 -B -m sprint2.visualization.generate --seed 2602 --output-dir /tmp/mrdf-demo
uv venv --python "$(command -v python3)" .venv-visualization
uv pip install --python .venv-visualization/bin/python -r sprint2/visualization/requirements-tests.txt
.venv-visualization/bin/python -B -m unittest -v sprint2.visualization.test_data
.venv-mrdf38/bin/python -B -m unittest -v sprint2.visualization.test_mrdf
```

Für einen Neuaufbau des Medienfixtures mit FFmpeg gilt die folgende Rezeptur. Aktuell liegt die damit erzeugte Datei im Beispielordner. Die Reproduzierbarkeitsprüfung für die JSON-Dateien vergleicht Bytes, die Medienprüfung vergleicht Dekodierzeitstempel und Metadaten.

```bash
mkdir -p sprint2/visualization/examples/public/media
ffmpeg -n -f lavfi -i 'testsrc2=size=160x90:rate=25:duration=8' \
  -f lavfi -i 'sine=frequency=330:sample_rate=16000:duration=8' \
  -af volume=0.1 -c:v libx264 -preset slow -crf 28 -pix_fmt yuv420p \
  -c:a aac -b:a 32k -movflags +faststart \
  sprint2/visualization/examples/public/media/demo-timing.mp4
```

Geprüft wurden neun Datentests und ein MRDF-Integrationstest. Die Datentests validierten beide Schemata, die Byte-Reproduzierbarkeit der mitgelieferten JSON-Dateien, die Referenztrennung, Scores, Klassen, Padding und Auffälligkeitsintervalle. Ein frischer Export unter Python 3.8.20 war bei Seed `2602` bytegleich mit den unter Python 3.13.7 erzeugten Beispielen. `ffprobe` bestätigte die Frame-Zeitpositionen aller gültigen Schritte beider Modalitäten im Demo-Raster. Der MRDF-Test benutzte CPU, Zufallsgewichte, `B=2` und `T=5`. Er prüfte tatsächliche Ausgaben `[2, 2]` und `[2, 5, 2]`, den Vergleich mit dem unmaskierten Mittel, die JSON-Rundreise mit getrennten Masken und die numerisch identischen Originalausgaben vor und nach dem Adapteraufruf.

## Lokaler Webprototyp

Das [Interface](interface/) verwendet React, TypeScript und Vite. Das Diagramm ist ein responsives SVG, der Player verwendet ein HTML5-Videoelement und die Schriften werden lokal geladen. Die Abhängigkeiten sind in `package-lock.json` festgehalten. Für den geprüften Lauf wurden Node `24.14.0`, Vite `8.4.2` und Playwright `1.62.1` verwendet.

### Installation und Start

```bash
cd sprint2/interface
npm ci
npm run dev
```

Vite zeigt die lokale URL an, standardmäßig `http://127.0.0.1:5173/`. Das Interface lädt beim Start Szenario 4, damit sich die überlappenden Ton- und Bildintervalle direkt ausprobieren lassen. Alle fünf vorhandenen Szenarien sind im Auswahlfeld verfügbar. Sie verweisen derzeit auf dasselbe acht Sekunden lange Demo-MP4. Jeder Wechsel lädt die zum gewählten JSON gehörende Videoreferenz neu in den Player und beginnt bei `0 s`.

Für eine Prüfung der Produktionsdateien werden nur die Build-Artefakte bereitgestellt.

```bash
npm run build
npm run preview
```

Der Ausgabeordner ist `sprint2/interface/dist/`. Für die Browser-Tests aus `sprint2/interface/` gilt der folgende Aufruf. Vor dem Testlauf eigene Dev- und Preview-Server dieses Projekts beenden. Vite verhindert parallele Instanzen desselben Befehlstyps, auch auf verschiedenen Ports. Die Tests starten Dev und Build-Vorschau auf `4173` bzw. `4174`.

```bash
PLAYWRIGHT_SKIP_BROWSER_GC=1 npx playwright install chromium
npm test
```

### Projektstruktur und Datenfluss

| Baustein | Aufgabe |
| --- | --- |
| [`scripts/prepare-data.mjs`](interface/scripts/prepare-data.mjs) und [`src/scenario-files.json`](interface/src/scenario-files.json) | Beschränken die öffentliche Bereitstellung auf die fünf Szenariodateien, das öffentliche Schema und das referenzierte MP4. Ajv prüft alle fünf Dateien gegen das vorhandene Draft-2020-12-Schema. |
| [`src/scenarios.ts`](interface/src/scenarios.ts) | Lädt das ausgewählte JSON und prüft beim Laden erneut Schema, Szenario-ID und Medienreferenz. Provenienz und Klassenlabels stammen aus der Datei. |
| [`src/app.tsx`](interface/src/app.tsx) | Hält die aktuelle Szenarioauswahl. Ein Wechsel bricht den alten Ladevorgang ab. Video, Bewertungen und Diagramm erhalten anschließend denselben geprüften Datensatz. |
| [`src/overview.tsx`](interface/src/overview.tsx) | Liest `clip_predictions` direkt. Das multimodale Urteil aus dem gemeinsamen Pfad steht über den beiden getrennten Hilfsurteilen für Ton und Bild. Die UI berechnet daraus keine neue Entscheidung. |
| [`src/timeline.ts`](interface/src/timeline.ts) und [`src/chart.tsx`](interface/src/chart.tsx) | Zeichnen gültige Schritte anhand von `timing` und `fake_score`, die Schwelle aus `anomaly.threshold` sowie die vorhandenen und durch gültige Schritte gestützten Auffälligkeitsintervalle. Kreise und eine durchgezogene Linie kennzeichnen Ton, Quadrate und eine gestrichelte Linie Bild. Die Intervallkategorien sind durch Muster und Text unterscheidbar. |
| [`src/player.tsx`](interface/src/player.tsx) und [`src/use-playback.ts`](interface/src/use-playback.ts) | Binden Videowiedergabe, Pause und Zeitleiste an `HTMLVideoElement.currentTime`. Während der Wiedergabe folgt die Diagrammmarkierung der Videouhr. Sprünge über Player, Datenpunkte oder Intervalle benutzen dieselbe Zeitbasis. |

Die gemeinsame Diagrammachse reicht über das ganze Video und von `0` bis `1`. Die Linie hält den jeweiligen Datenwert bis `end_ms` und wechselt am Beginn eines unmittelbar folgenden Intervalls. Zeitlücken bleiben sichtbar. Die senkrechte Abspiellinie hat ein Dreieck unterhalb der Skalenfläche. Die Spielzeit steht als „Abspielposition“ unter dem Diagramm. Der einzige seekbare Ort eines Datenpunkts ist sein `start_ms`; ein Intervall springt an seinen eigenen Anfang. Bei Tastaturfokus auf einem Punkt bewegen Pfeiltasten den Fokus zwischen Punkten, Eingabe oder Leertaste springen zur Position. Die Intervallliste ist als Reihe normaler Schaltflächen bedienbar.

Die Provenienz ist sichtbar als „Simulierte Studiendaten“ oder „CPU-Test · Zufallsgewichte“. Die mitgelieferten Szenarien sind Simulationen. Die UI verwendet deren Schritt-Logits in der bereits im JSON normierten Form `fake_score`. Die schrittweise Auslesung ist eine Erweiterung der originalen Clip-Klassifikation. Sie liefert keine kalibrierte Wahrscheinlichkeit und ist kein Nachweis einer Manipulation im gezeigten Bild oder Ton. Der Prototyp verwendet die dokumentierte Demo-Zeitbasis. Der originale MRDF-Modellcode wurde für diese Implementierung nicht bearbeitet. Die [Studiendemo](#experimentelle-studiendemo) bindet beide Ansichten in die Datenbedingung ein.

### Öffentliche und private Daten

Das Vite-Projekt hat `interface/` als Root. Das Skript bereitet einen eigenen generierten öffentlichen Ordner aus einer Dateiliste vor. Die Pfade werden gegen das tatsächliche öffentliche Quellverzeichnis aufgelöst. Die Geschwisterdatei `examples/private/reliance.json` und ihr Schema liegen außerhalb dieses Bereichs. Der Entwicklungsserver ist auf Loopback und den Frontend-Dateisystembereich beschränkt. `npm run build` kopiert ausschließlich die vorbereiteten öffentlichen Dateien. [Vites Regeln für die dev-Dateifreigabe](https://vite.dev/config/server-options#server-fs-allow)

Die Tests prüften die Erreichbarkeit der öffentlichen JSON-Datei und Byte-Range-Antworten für das MP4 auf Dev-Server und Build-Vorschau. Direkte Anfragen nach der privaten Auswertungsdatei wurden sowohl über URL-Pfade als auch über Vites Dateisystemroute mit `403` oder `404` beantwortet. Die Tests durchsuchen außerdem die Build-Dateiliste, Text-Bundles und tatsächlichen Browser-Anfragen. Sie fanden keine private Auswertungsdatei oder deren Feldnamen im ausgelieferten Build. Für die spätere Bereitstellung ist `dist/` der öffentliche Root. Das Repository enthält den simulierten Referenzschlüssel für die Offline-Tests.

### Abschlussprüfung im Browser

Das aktuelle [Testprotokoll](abgabe/start-und-tests.md#ergebnisse) bündelt die technischen Nachweise. Die [HCI-Sichtung](abgabe/hci-pruefung.md) belegt die Korrekturen am 0-s-Marker, an den Beschriftungen und am schmalen Player. Sie beruht auf einer heuristischen Prüfung und Browser-Sichtprüfung.

Im Abschlussaudit wurden die gemeinsame deutsche Klassenbeschriftung in `scenarios.ts`, ihre Verwendung in Clipübersicht und Demo, die Hinweise und der Marker in `chart.tsx` sowie das mobile Layout in `styles.css` überarbeitet. Die bestehenden Playwright-Fälle bekamen Prüfungen für den Marker außerhalb der Datenfläche, den zugänglichen Tonknopf bei 320/390 px und den bytegleichen erneuten Export derselben Sitzung. Es wurden dieselben fünf Stimuli und dieselbe Erklärungsfreigabe geprüft.

## Experimentelle Studiendemo

Das React-Interface ergänzt den bestehenden Visualisierungsprototyp um den Modus **Studiendemo**. Die frei wählbare Videoanalyse bleibt auf `/`. Die Studiendemo ist dort verlinkt und unter `/?view=study` direkt erreichbar. Sie verwendet die fünf vorhandenen Szenarien, dasselbe synthetische Testvideo und vorab festgelegte simulierte Empfehlungen.

Die im Projektchat bereitgestellte Sprint-2-Rückmeldung der Betreuung bestätigt die Clipübersicht und den gemeinsamen synchronisierten Signalverlauf. Sie verlangt eine quellengebundene Einordnung in Stufe 4, nachvollziehbare Zeitbezüge sowie korrekte und beide Arten inkorrekter Empfehlungen. Die daraus folgenden Grenzen und Stimulusentscheidungen sind unten dokumentiert.

### Ablauf und Zuteilung

1. Die Begrüßung erklärt die Simulation, mögliche KI-Fehler, die Grenzen der Signalansichten und die lokale Speicherung. Die Teilnahme an der Demo beginnt mit einem Pseudonym wie `DEMO-01`. Es werden weder Name noch Kontakt- oder Demografiedaten abgefragt.
2. Im ersten Block erscheinen nacheinander alle fünf Videos. Pro Video werden **Echt/Manipuliert** und Sicherheit von **1 bis 7** gespeichert. Ein gespeichertes Ersturteil ist gesperrt.
3. Erst nach dem fünften gespeicherten Ersturteil beginnt der zweite Block in derselben Clipreihenfolge. Unter dem jeweiligen Ersturteil erscheint die vorab zugewiesene Ansicht. Danach werden Zweiturteil und Sicherheit im gleichen Antwortformat erfasst.
4. Nach jedem Zweiturteil folgen Hilfreichkeit und Verständlichkeit auf Skalen von **1 bis 7** sowie freiwilliger Freitext. In der Kontrollbedingung gibt es nur das optionale Textfeld. Der Abschluss weist auf den JSON-Download und das anschließende Entfernen der lokalen Sitzung hin.

| Stufe im zweiten Block | Sichtbare Unterstützung |
| --- | --- |
| **1** | Kontrollbedingung mit erneutem Urteil ohne KI-Ergebnis. Hilfreichkeit, Verständlichkeit und KI-Empfehlung werden als `null` gespeichert. |
| **2** | Nur das binäre KI-Ergebnis. |
| **3** | Binäres KI-Ergebnis und die vorab erzeugte allgemeine Erklärung. |
| **4** | Binäres KI-Ergebnis, beide freigegebenen Ansichten und die vorab erzeugte datenbezogene Erklärung. |

Die Projektaufgabe beginnt mit einem Urteil ohne KI und nennt danach drei Unterstützungsformen. Für den verlangten Vergleich aller vier Stufen wird Stufe 1 zusätzlich als Wiederholungsbedingung ohne KI operationalisiert. So kann in der späteren Auswertung auch eine Änderung allein durch erneutes Ansehen erfasst werden. Von PIA übernommen sind die gesperrte Erstentscheidung, die identische Urteilsskala und die konditionsabhängige Anzeige. PIA blendet Unterstützung unmittelbar nach einem Ersturteil ein und verwendet andere Bedingungen. Hier ist der gesamte Ersturteilsblock abgeschlossen, bevor die erste Empfehlung sichtbar wird. Ein Wechsel innerhalb jedes Clips wäre kürzer, könnte aber das Ersturteil zum nächsten Clip beeinflussen. Eine reine Zuteilung zwischen Personen würde die Vergleichbarkeit innerhalb derselben Person aufgeben. Die gewählte Blocktrennung verhindert im regulären Ablauf, dass KI-Hinweise in Ersturteile derselben Sitzung hineinwirken. Erinnerung an den Clip, die Anzeige des eigenen Ersturteils und mögliche Übertragung zwischen Unterstützungsbedingungen im zweiten Block sind verbleibende Einflüsse. [Schemmer et al. zu Appropriate Reliance](https://arxiv.org/abs/2302.02187)

Der Demo-Plan kreuzt **fünf zyklische Clipstarts** mit **vier Bedingungsreihenfolgen** (`1,2,4,3`, `2,3,1,4`, `3,4,2,1` und `4,1,3,2`). An fünfter Stelle wiederholt sich die erste Bedingung. Die Zuordnung wird beim Start gespeichert. Die Codes `DEMO-01` bis `DEMO-20` bilden die 20 Slots eindeutig ab. Für andere gültige Codes gibt es eine deterministische Hash-Zuordnung für freie Demoläufe. `DEMO-01` zeigt beispielsweise `demo-01` bis `demo-05` in den Stufen `1,2,4,3,1`. Über alle 20 Slots wird jede Kombination aus Szenario, Position und Bedingung genau einmal erreicht. Das ist eine planbare Demo-Rotation. Bei fünf tatsächlichen Personen entsteht dadurch noch keine vollständige Balance, und die fünfte Position kann zusätzliche Reihenfolgeeffekte erzeugen. Für den Real-Pilot sind die Slotzuweisung, Stimuli und Reihenfolgen vorab festzulegen. [Gegenbalancierung von Reihenfolgeeffekten nach Williams](https://www.publish.csiro.au/ch/ch9490149)

### Visuelle Aussagen und Grenzen

| Ansicht in Stufe 4 | Daten und Transformation | Aussage, Nutzen und Fehlinterpretation |
| --- | --- | --- |
| Clipübersicht | `clip_predictions` aus dem öffentlichen JSON. Die drei bereits berechneten binären Labels werden als „Echt“ oder „Manipuliert“ angezeigt. Das Gesamturteil steht zuerst, die Ton- und Bildurteile stammen aus den jeweiligen Hilfszweigen. | Unterstützt den Vergleich der drei strukturell verschiedenen Urteile und macht Widersprüche sichtbar. Aus Übereinstimmung folgt weder eine Mehrheitsentscheidung noch ein Manipulationsbeleg. In der Demo haben die Urteile den Status simulierter Empfehlungen. |
| Gemeinsamer Signalverlauf | `fake_score`, Gültigkeit und Zeitgrenzen je Schritt. Die beiden Signale stammen aus der schrittweisen Anwendung der Audio- und Video-Klassifikatoren auf die projizierten Sequenzen. Das ist die in der [Datenpipeline](#mrdf-auslesung-und-bewusste-erweiterung) dokumentierte Erweiterung des Originals. Auffälligkeiten verwenden die öffentliche Schwelle `0,70`; Muster und Text unterscheiden Ton, Bild und Überlappung. | Erlaubt einen zeitlichen Vergleich und das Wiederansehen markierter Abschnitte. Der Score ist weder eine kalibrierte Wahrscheinlichkeit noch ein forensischer Nachweis oder eine Ursache des Gesamturteils. Die Synchronisierung folgt der dokumentierten Demo-Zeitbasis. Gültigkeitslücken bleiben Lücken. |

Zwei der fünf vorab festgelegten Empfehlungen sind im separaten, simulierten Referenzplan falsch (**40 %**). Das trifft einmal ein falsches „Echt“ und einmal ein falsches „Manipuliert“. Mit fünf Fixtures deckt das beide Fehlerarten und korrekte Empfehlungen im Funktionscheck ab. Auf einzelne Bedingungspfade wird je nach Rotation nur ein Teil dieser Empfehlungen angezeigt. Für eine reale Erhebung sind möglichst je unterstützter Bedingung hinreichend viele korrekte und beide Arten inkorrekter Empfehlungen vorzusehen. Deren Anteil sollte aus der Stimulus- und Zuteilungsmatrix sowie den Reliance-Fallzahlen im Pilot begründet werden. Nur Durchgänge mit gezeigter KI-Empfehlung gehören in die KI-Reliance-Berechnung. Aus dieser Demo wird keine Stichproben- oder Wirksamkeitsaussage abgeleitet.

### Datenfluss und Datenschutz

| Bereich | Inhalt und Zugriff |
| --- | --- |
| Öffentliche Stimuli | [`prepare-data.mjs`](interface/scripts/prepare-data.mjs) validiert die unveränderten Stimulus-JSONs und erzeugt zusätzlich `study/stimuli.json` mit neutralen IDs, Medienreferenzen, Dauer und Datensatzversion. Dieser Index enthält keine Urteile. `study/recommendations/` stellt nur die binären Empfehlungen für Stufen 2 und 3 bereit. Vollständige Visualisierungsdaten lädt der Studiemodus ausschließlich für den aktuellen Durchgang in Stufe 4 und erst nach dem Ersturteilsblock. |
| Studiendurchführung | [`protocol.ts`](interface/src/study/protocol.ts) verwaltet die Phasen und speichert jeden abgesendeten Schritt unter `mrdf-study-demo-v1` im lokalen Browserspeicher. Ein Neuladen setzt an der gespeicherten Stelle fort. Ein veralteter Tab wird beim nächsten Schreibversuch auf einen neueren Stand hingewiesen. Der explizite Abschlussdownload überträgt die JSON-Datei an das lokale Dateisystem. Eine Entfernung im Browser erfolgt separat nach Bestätigung. |
| Private Auswertung | Die Referenzlabels und die Korrektheit der Empfehlungen bleiben in [`visualization/examples/private/`](visualization/examples/private/). Der Studienexport enthält nur tatsächlich für die Oberfläche freigegebene Empfehlungen. Die Zuordnung zu den Referenzen erfolgt später außerhalb des Browsers anhand von Szenario-ID und Daten-/Generatorversion. |

Der Export erfasst pro Sitzung Pseudonym, Sitzungs-ID, Start und Ende, Interface- und Schemaversion sowie Rotationsplan und Slot. Pro Durchgang speichert er `order`, `scenario_id`, `video_id`, `data_version`, `assigned_condition`, die Zeitpunkte der beiden Ansichten, beide Urteile mit Sicherheitswert und Absendezeit, `presentation.displayed_recommendation`, Erklärungstyp und -status sowie Feedback mit Erfassungszeit. Die `presentation.available_at` dokumentiert die Freigabe zur Anzeige. Sie misst keinen Blickkontakt und keine Lesezeit. Bei einem Lade- oder Speicherfehler wird die Unterstützung nicht freigegeben bzw. das Formular bleibt für eine Wiederholung offen. Der lokale Export speichert keine IP-Adressen oder Mediendaten.

Die eingebettete Sperre trennt Phasen im regulären Demoablauf. Die öffentlichen Demo-URLs und die freie Visualisierungsansicht bleiben absichtlich direkt adressierbar. Für eine beaufsichtigte reale Erhebung gehören die freie Vorschau auf eine getrennte Oberfläche und die phasenabhängige Stimulusfreigabe in einen serverseitig kontrollierten Ablauf. Die privaten Referenzen bleiben auch im lokalen Dev-Server und Build unerreichbar. Der lokale Browserspeicher ist ein Demo-Ablageort, kein verschlüsseltes Studienarchiv.

### Erklärungen und Vorarbeiten für spätere Projektphasen

Stufe 3 und 4 laden über die bestehende Provider-Schnittstelle die [versionierten LLM-Erklärungen](#versionierte-llm-erklärungen). Der Pilot, die Nutzerstudie und die Auswertung sind Gegenstand der nächsten Projektphase.

### Reproduzieren und verifizieren

Mit dem [lokalen Startbefehl](#installation-und-start) die URL mit `/?view=study` öffnen und für einen vollständigen Beispielablauf `DEMO-01` eingeben. Die Studiendemo speichert nach jeder Abgabe und bietet am Ende den JSON-Download. Der Visualisierungsprototyp öffnet sich über `/`. Die [Start- und Testanleitung](abgabe/start-und-tests.md) enthält die aktuellen Befehle und die geprüften Ergebnisse.

### Codeänderungen und KI-Unterstützung

Neu sind die Studieneinstiege, Formulare und Stile in `src/study/`, das versionierte Zustands- und Exportmodell, der Demo-Rotationsplan, die schmalen Stimulus-/Empfehlungsloader und die beiden Erklärungsverträge. Erweitert wurden der App-Einstieg und die Navigation, das Staging-Skript, die Typisierung der vorhandenen Stimulus-Provenienz sowie die parametrierbaren Beschriftungen der Clipübersicht. Player, synchronisierter Zeitverlauf, Stimulus-JSON-Schema und privater Referenzschlüssel werden weiterverwendet. Pixelwerte, Modellcode und Szenariowerte wurden für diese Erweiterung nicht bearbeitet. Codex unterstützte das Lesen und Vergleichen der Projektquellen, die Ausarbeitung der Demo-Zuteilung, TypeScript- und CSS-Implementierung, Browser-Tests, Sichtprüfung und diese Dokumentation.

## Versionierte LLM-Erklärungen

Interface `1.2.0` verwendet in der Studiendemo die vorab erzeugte Freigabe `demo-explanations-v1`. Grundlage sind § 4 der Projektaufgabe zur technischen Fundierung und die Rückmeldung der Betreuung. Stufe 3 darf keine clipspezifischen Gründe erfinden. Stufe 4 soll Evidenz auf unterschiedlichen Ebenen einordnen, auch bei abweichenden Urteilen. Der vorhandene Versuchsablauf, die Visualisierungen und das öffentliche Stimulus-Schema werden weiterverwendet.

### Eingaben und Prompts

| Erklärungsart | Eingabeschema für das Modell |
| --- | --- |
| [`general.de.v1`](interface/explanation-authoring/prompts/general.de.v1.md) | `kind`, binäres `recommendation`, `source=simulated_study` und `origin` mit der dokumentierten Herkunft als simulierte Entsprechung von `m_logits`. Es gibt je eine feste Erklärung für `real` und `fake`. |
| [`data-based.de.v1`](interface/explanation-authoring/prompts/data-based.de.v1.md) | Zusätzlich Szenario und Datenversion, `clip_results` für Ton, Bild und Gesamt, `signals` für beide Hilfszweige mit `valid_mask` und gültigen `points` (`id`, `start_ms`, `end_ms`, `fake_score`), Schwelle, Zeitbasis, markierte Intervalle mit Kategorie und Modalitätsabdeckung, Vergleichsmerkmale, dokumentierte Interpretationsgrenzen und die für diesen Fall zugelassenen Einordnungstexte. |

Die Eingaben werden in [`explanation-contract.ts`](interface/src/study/explanation-contract.ts) aus validierten öffentlichen Stimuli aufgebaut. Der Generator liest nur die erlaubten Dateien unter `examples/public`. Er enthält weder eine Schnittstelle zum Studienexport noch einen Lesezugriff auf die privaten Referenzlabels. Die allgemeine Erklärung erhält auch keine Szenario-ID, maskierten Schritte oder Clip-Scores. Die beiden allgemeinen Texte werden für alle gleich klassifizierten Stimuli derselben Datenversion wiederverwendet. Die Datenversion liegt im Archivdatensatz und ist kein zusätzliches Feld im allgemeinen Modell-Request.

### Erzeugung und Einfrieren

[`generate-explanations.ts`](interface/scripts/generate-explanations.ts) sendet pro Erklärung eine Systemnachricht mit dem versionierten Prompt und eine Nutzernachricht mit genau einem Daten-JSON an das lokale Ollama unter `127.0.0.1`. Das Modell formuliert Stufe 3 frei. In Stufe 4 wählt es Intervall-IDs und eine passende Einordnung aus einer fachlich geprüften Menge. Diese Einschränkung wurde nach der Sichtung freier Entwürfe eingeführt, die zwar korrekte Klassen und Intervall-IDs enthielten, aber unter anderem den Fusionspfad als dritten Hilfsklassifikator bezeichneten oder markierte Stellen stellvertretend für den ganzen Clip deuteten. Als Modell der Freigabe ist `qwen3.5:4b` mit vollständigem Ollama-Modelldigest und Ollama-Version hinterlegt. Der Prompt und die Eingabe werden jeweils mit SHA-256 festgehalten. Der Browser ruft nur die geprüfte Fassung ab. Zur Wiedergabe reicht der bestehende lokale Vite-Start ohne Ollama oder Schlüssel. [Ollama zu strukturierten Antworten](https://docs.ollama.com/capabilities/structured-outputs)

Die [freigegebenen Datensätze](interface/explanation-authoring/releases/demo-v1.json) enthalten Modellkennung, Modelldigest, Promptversion und -hash, Datenversion, Eingabe-Hash, Erzeugungszeit und akzeptierten Seed. Die [Freigabeprüfsummen](interface/src/study/explanation-lock.json) binden den Inhalt jedes Datensatzes. Dev und Build prüfen vor dem Staging die Freigabe, Datenversion und lokale Promptdatei. Pro Szenario und Stufe wird nur die benötigte Erklärung geladen und nochmals gegen das konkrete Eingabe-JSON und die Freigabeprüfsumme verifiziert. Der Studienexport hält die Erklärung-ID, alle genannten Metadaten und den Freigabehash fest. Damit lässt sich der tatsächlich angezeigte Text über dieselbe Interfaceversion rekonstruieren. Bestehende Sitzungen mit der früheren Platzhalter-Version benötigen für einen neuen Demodurchlauf eine neue Sitzung. Alte Exporte bleiben eigenständige Dateien.

Der Browser benötigt für Web Crypto eine vertrauenswürdige lokale URL oder HTTPS. Für neue **Entwürfe** muss Ollama lokal laufen und das Modell `qwen3.5:4b` mit dem im Skript erwarteten Digest verfügbar sein. Im Verzeichnis `sprint2/interface/` ausführen.

```bash
npm ci
npm run explanations:generate -- /tmp/mrdf-explanations-neuer-entwurf.json
```

Der Befehl erzeugt ausschließlich eine neue Datei und ändert die aktive Freigabe nicht. Nach der fachlichen Sichtung gehören das neue Archiv und der Hash `sha256(canonicalJson(record))` jedes freigegebenen Datensatzes in die versionierte Freigabe. Der Einfriermechanismus garantiert identische Wiedergabe derselben Freigabe mit derselben Interfaceversion. Ein späterer Modelllauf bleibt eine neue Generierung, auch bei gleichem Seed.

### Automatische und inhaltliche Prüfung

- **Struktur und Tatsachen.** Der Generator verlangt ein JSON gemäß Ausgabeschema. Die Regeln vergleichen die ausgegebenen Klassen mit dem öffentlichen Stimulus, akzeptieren eindeutige Intervall-IDs nur aus der gültigen markierten Evidenz und verlangen eine Auswahl für jede vorhandene Auffälligkeitskategorie. Der sichtbare Text übernimmt Klassen, ihr Verhältnis zueinander, Schwelle, Zeitgrenzen und Kategorien direkt aus den geprüften Daten. Die Modellantwort bestimmt die geprüfte Einordnung.
- **Grenzen der Einordnung.** Die freie allgemeine Erklärung ist kurz und wird auf nicht zulässige Medienmerkmale, Zahlen, Klassennamen, Modalitäten, Scores und Zeitbezüge geprüft. In Stufe 4 vergleicht der Validator den gewählten Wortlaut exakt mit den zum Signalmuster zugelassenen Textoptionen. Ein fester Hinweis benennt Simulation, fehlende Kalibrierung und die Trennung von Signalen und Gesamturteil.
- **Fachliche Sichtung.** Formregeln und Belegabgleich können Plausibilität, implizite Kausalität, irreführende Verneinungen, fallbezogene Relevanz oder sprachliche Verständlichkeit nicht vollständig prüfen. Deshalb wird der jeweilige Entwurf zusammen mit seiner gerenderten Fassung und dem öffentlichen Stimulus gelesen. Nur die geprüfte Fassung erhält eine Freigabeprüfsumme. Die Simulation kann dabei noch keine Aussage über Nutzen oder Verständnis bei Versuchspersonen liefern.
- **Fehlerpfad.** Bei fehlender Erklärung, geänderten Daten, Prüfsummenfehlern oder Ladefehlern bleibt die Erklärung verborgen. Die Ansicht zeigt einen Fehler und erlaubt es, erneut zu laden. Der Durchgang wird dadurch nicht zu einer anderen Unterstützungsbedingung. Die bereits gespeicherten Ersturteile bleiben bestehen.

### Geprüfte Beispiele

Für die Prüfung der beiden Fehlerrichtungen wurden die Empfehlungen offline mit dem getrennten simulierten Referenzschlüssel verglichen. Die Bewertung in der letzten Spalte ist Teil dieser Dokumentation. Sie wird weder an Ollama gesendet noch in die Erklärung oder das Browser-Build aufgenommen.

| Öffentlicher Stimulus | Clipurteile und belegte Angaben in der Erklärung | Offline-Bewertung der Empfehlung |
| --- | --- | --- |
| `demo-01` | Alle drei Clipurteile „Echt“. Keine Markierung für gültige Schritte. | Simuliert korrekt |
| `demo-02` | Ton und Gesamt „Manipuliert“, Bild „Echt“. Der Hinweis zum erneuten Prüfen des Tons bezieht sich auf 2 bis 4,6 s. | Simuliert korrekt |
| `demo-03` | Alle drei Clipurteile „Echt“. Die lokale Bildmarkierung bei 3 bis 3,8 s wird getrennt vom Clipurteil eingeordnet. | Simuliert falsch „Echt“ |
| `demo-04` | Alle drei Clipurteile „Manipuliert“. Die Erklärung nennt den gemeinsamen Abschnitt von 3 bis 4,6 s und die angrenzenden Markierungen jeweils einer Modalität. | Simuliert korrekt |
| `demo-05` | Ton und Bild „Echt“, Gesamt „Manipuliert“. Die Erklärung ordnet die getrennten Markierungen bei 1,4 bis 2,8 s und 3,6 bis 5 s ohne Ursachenzuschreibung ein. | Simuliert falsch „Manipuliert“ |

Für `demo-03` enthält die Eingabe in Stufe 4 beispielsweise das Intervall `i1` von `3000` bis `3800` ms auf der Demo-Zeitbasis. In diesen vier gültigen Schritten liegt das Bild jeweils zwischen rund 0,92 und 0,94 und damit über der Schwelle 0,70. Der Ton liegt zwischen rund 0,19 und 0,22. Die Klasse für den ganzen Clip bleibt in allen drei Pfaden `real`. Der Generator prüft die drei genannten Klassen und `i1` gegen die öffentlichen Daten. In der Sichtprüfung wurde zusätzlich kontrolliert, dass die Erklärung die Stelle zum Nachsehen vorschlägt, ohne die Bildmarkierung als Manipulationsnachweis oder Begründung des Gesamturteils zu deuten. In Stufe 3 geht von demselben Stimulus nur die Empfehlung „Echt“ mit ihrer Herkunft in den Modell-Request ein.

### Erzeugungsnachweis und Codeänderungen

Am 9. Dezember 2026 erzeugte lokales Ollama `0.40.19` mit `qwen3.5:4b` alle sieben freigegebenen Erklärungen mit Seed `2602`. Beide allgemeinen und alle fünf datenbasierten Texte wurden im gerenderten Wortlaut geprüft. Die Abschlussprüfung validierte dieselbe Freigabe und prüfte Anzeige, Fehlerfälle, Datentrennung und Export. [Aktueller Testnachweis](abgabe/start-und-tests.md#ergebnisse)

Hinzu kamen die Prompt- und Freigabedateien, das lokale Generierungsskript, der Vertrag für Evidenz und Validierung sowie die buildseitige Freigabeprüfung. Der bestehende `ExplanationProvider` lädt die geprüften Texte. Die Unterstützungsansicht zeigt die freigegebenen Absätze und der Studienexport in Version `1.1.0` erfasst die Freigabemetadaten. Codex implementierte und prüfte den Code und sichtete die mit Ollama erzeugten Entwürfe. Die angezeigte Einordnung in Stufe 4 kombiniert die Auswahl aus den geprüften Textoptionen mit den belegten Fakten aus der Datenpipeline.
