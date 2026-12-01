import { useState } from 'react';
import { RichTextEditor } from '../../components/rich/RichTextEditor';
import { Button, cardClasses } from '../../components/ui';
import { toAppError } from '../../lib/errors';

const MAX = 5000;

/** The lesson's key notes: shown to learners under the video or before the questions (Day 28). */
export function NotesPanel({
  initial,
  onSave,
}: {
  initial: string;
  onSave: (notes: string) => Promise<void>;
}) {
  const [notes, setNotes] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const changed = notes !== initial;

  return (
    <section aria-labelledby="notes-heading" className={cardClasses('flex flex-col gap-4 p-5')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="notes-heading" className="m-0 text-xl font-semibold">
          Key notes
        </h2>
        {changed && <span className="text-sm font-bold text-glow-ink">Unsaved changes</span>}
      </div>
      <RichTextEditor
        label="Notes for learners"
        value={notes}
        onChange={setNotes}
        maxLength={MAX}
        hint="The few things to remember. Learners see these with the lesson."
      />
      {problem && (
        <p role="alert" className="m-0 text-sm font-bold text-ember-ink">
          {problem}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-3">
        {changed && (
          <Button variant="ghost" onClick={() => setNotes(initial)} disabled={busy}>
            Discard
          </Button>
        )}
        <Button
          variant="violet"
          disabled={!changed}
          loading={busy}
          loadingText="Saving…"
          onClick={async () => {
            setBusy(true);
            setProblem(null);
            try {
              await onSave(notes.trim());
            } catch (error) {
              setProblem(toAppError(error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          Save notes
        </Button>
      </div>
    </section>
  );
}
