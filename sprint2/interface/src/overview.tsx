import { AudioLines, Film, ScanLine } from 'lucide-react';
import { labelText, modalityNames, modalities } from './scenarios';
import type { Clip } from './scenarios';

export function Overview({ clip, title = 'KI-Gesamturteil' }: {
  clip: Clip; title?: string;
}) {
  const predictions = clip.clip_predictions;
  return (
    <section className="overview panel" aria-labelledby="overview-heading">
      <h2 id="overview-heading">Clipbewertung</h2>
      <div className="main-verdict" data-testid="verdict-multimodal">
        <div>
          <p>{title}</p>
          <strong>{labelText(predictions.multimodal.label)}</strong>
          <span>Gemeinsame Auswertung von Ton und Bild</span>
        </div>
        <span className="verdict-symbol"><ScanLine size={30} strokeWidth={1.6} aria-hidden="true" /></span>
      </div>
      <div className="modality-verdicts">
        {modalities.map((modality) => {
          const Icon = modality === 'audio' ? AudioLines : Film;
          return (
            <div className={`modality-verdict ${modality}`} key={modality} data-testid={`verdict-${modality}`}>
              <span className="modality-symbol"><Icon size={20} aria-hidden="true" /></span>
              <div><p>{modalityNames[modality]}urteil</p><strong>{labelText(predictions[modality].label)}</strong></div>
            </div>
          );
        })}
      </div>
      <p className="overview-note">Das Modell verarbeitet Ton und Bild für das Gesamturteil in einem eigenen Pfad. Ton- und Bildurteil werden separat berechnet.</p>
    </section>
  );
}
