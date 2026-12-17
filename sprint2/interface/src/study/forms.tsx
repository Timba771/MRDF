import { useId, useState } from 'react';
import type { FormEvent } from 'react';
import { labelText } from '../scenarios';
import type { Label } from '../scenarios';
import type { Answer, Feedback } from './protocol';

function Rating({ label, low, high, value, onChange }: {
  label: string; low: string; high: string; value: number | null; onChange: (value: number) => void;
}) {
  const name = useId();
  const scale = useId();
  return (
    <fieldset className="study-field" aria-describedby={scale}>
      <legend>{label}</legend>
      <div className="study-options rating-options">
        {[1, 2, 3, 4, 5, 6, 7].map((rating) => (
          <label key={rating}><input type="radio" name={name} checked={value === rating}
            onChange={() => onChange(rating)} /><span>{rating}</span></label>
        ))}
      </div>
      <div className="study-scale" id={scale}><span>1 · {low}</span><span>7 · {high}</span></div>
    </fieldset>
  );
}

export function DecisionForm({ first, disabled = false, onSubmit }: {
  first?: boolean; disabled?: boolean; onSubmit: (answer: Answer) => void;
}) {
  const name = useId();
  const heading = useId();
  const [label, setLabel] = useState<Label | null>(null);
  const [confidence, setConfidence] = useState<number | null>(null);
  const [issue, setIssue] = useState('');

  function submit(event: FormEvent) {
    event.preventDefault();
    if (disabled) return;
    if (label === null || confidence === null) {
      setIssue('Bitte wähle ein Urteil und eine Sicherheit von 1 bis 7.');
      return;
    }
    setIssue('');
    onSubmit({ label, confidence });
  }

  return (
    <form className="study-card panel" aria-labelledby={heading} onSubmit={submit}>
      <h2 id={heading}>{first ? 'Ersturteil' : 'Zweiturteil'}</h2>
      <fieldset disabled={disabled} className="study-form-fields">
        <fieldset className="study-field">
          <legend>Wie beurteilst du den Clip?</legend>
          <div className="study-options verdict-options">
            {(['real', 'fake'] as const).map((value) => (
              <label key={value}><input type="radio" name={name} checked={label === value}
                onChange={() => setLabel(value)} /><span>{labelText(value)}</span></label>
            ))}
          </div>
        </fieldset>
        <Rating label="Wie sicher bist du dir?" low="Sehr unsicher" high="Sehr sicher" value={confidence} onChange={setConfidence} />
        {issue && <p role="alert" className="study-error">{issue}</p>}
        <button className="study-primary" type="submit">{first ? 'Ersturteil speichern' : 'Zweiturteil speichern'}</button>
      </fieldset>
    </form>
  );
}

export function FeedbackForm({ control, onSubmit }: { control: boolean; onSubmit: (data: Feedback) => void }) {
  const heading = useId();
  const [helpfulness, setHelpfulness] = useState<number | null>(null);
  const [understandability, setUnderstandability] = useState<number | null>(null);
  const [text, setText] = useState('');
  const [issue, setIssue] = useState('');

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!control && (helpfulness === null || understandability === null)) {
      setIssue('Bitte beantworte beide Fragen auf der Skala von 1 bis 7.');
      return;
    }
    setIssue('');
    onSubmit({ helpfulness, understandability, free_text: text });
  }

  return (
    <form className="study-card panel" aria-labelledby={heading} onSubmit={submit}>
      <h2 id={heading}>Rückmeldung zum Durchgang</h2>
      {control ? <p className="study-muted">Weitere Hinweise zum Durchgang kannst du freiwillig ergänzen.</p> : (
        <>
          <Rating label="Wie hilfreich war die Unterstützung?" low="Gar nicht hilfreich" high="Sehr hilfreich"
            value={helpfulness} onChange={setHelpfulness} />
          <Rating label="Wie verständlich war die Unterstützung?" low="Gar nicht verständlich" high="Sehr verständlich"
            value={understandability} onChange={setUnderstandability} />
        </>
      )}
      <label className="study-text-label">
        Was hat geholfen oder war unklar? <span>Optional</span>
        <textarea maxLength={500} rows={3} value={text} onChange={(event) => setText(event.currentTarget.value)}
          placeholder="Bitte gib keine Namen oder Kontaktdaten ein." />
      </label>
      {issue && <p role="alert" className="study-error">{issue}</p>}
      <button className="study-primary" type="submit">Rückmeldung speichern</button>
    </form>
  );
}
