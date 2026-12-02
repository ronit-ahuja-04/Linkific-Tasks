import { ImagePlus, Trash2 } from 'lucide-react';
import { useEffect, useId, useRef, useState, type DragEvent } from 'react';
import { Guardian } from '../../components/characters';
import { Button, ConfirmDialog, cardClasses } from '../../components/ui';
import { removeCover, uploadCover } from '../../lib/api/studio';
import { signedUrl } from '../../lib/api/storage';
import { toAppError } from '../../lib/errors';
import { COVER, prepareCover } from '../../lib/image';
import type { Course } from '../../lib/types';
import { useToast } from '../toast/useToast';

type Phase =
  | { name: 'idle' }
  | { name: 'preparing' }
  | { name: 'uploading'; fraction: number }
  | { name: 'removing' };

/**
 * The island's cover image (Day 28). The chosen image is cropped to 16:9, shrunk and converted to WebP in the
 * browser, shown at once as a preview while it uploads, and only then saved to the course.
 */
export function CoverPicker({
  course,
  onChanged,
}: {
  course: Course;
  onChanged: () => Promise<void>;
}) {
  const toast = useToast();
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [signed, setSigned] = useState<{ path: string; url: string } | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>({ name: 'idle' });
  const [problem, setProblem] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [confirming, setConfirming] = useState(false);

  // The saved cover, through a short-lived signed link (kept with its path, so a link for an old cover is never
  // shown for a new one).
  useEffect(() => {
    const path = course.cover_path;
    if (!path) return;
    let current = true;
    signedUrl('course-media', path).then(
      (url) => current && setSigned({ path, url }),
      () => {},
    );
    return () => {
      current = false;
    };
  }, [course.cover_path]);
  const saved = signed && signed.path === course.cover_path ? signed.url : null;

  // Free the local preview once it's no longer shown.
  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  const busy = phase.name !== 'idle';

  async function choose(file: File | undefined) {
    if (!file || busy) return;
    setProblem(null);
    setPhase({ name: 'preparing' });
    try {
      const cover = await prepareCover(file);
      setPreview(URL.createObjectURL(cover));
      setPhase({ name: 'uploading', fraction: 0 });
      await uploadCover(course.id, cover, course.cover_path, (fraction) =>
        setPhase({ name: 'uploading', fraction }),
      );
      toast.success('Cover saved.');
      await onChanged();
    } catch (error) {
      setPreview(null);
      setProblem(toAppError(error).message);
    } finally {
      setPhase({ name: 'idle' });
      if (input.current) input.current.value = '';
    }
  }

  async function remove() {
    if (!course.cover_path) return;
    setConfirming(false);
    setPhase({ name: 'removing' });
    try {
      await removeCover(course.id, course.cover_path);
      setPreview(null);
      toast.success('Cover removed.');
      await onChanged();
    } catch (error) {
      setProblem(toAppError(error).message);
    } finally {
      setPhase({ name: 'idle' });
    }
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    void choose(e.dataTransfer.files[0]);
  };

  const shown = preview ?? saved;
  const percent = phase.name === 'uploading' ? Math.round(phase.fraction * 100) : 0;

  return (
    <section
      aria-labelledby={`${inputId}-heading`}
      className={cardClasses('flex flex-col gap-3 p-4')}
    >
      <h2 id={`${inputId}-heading`} className="m-0 text-lg font-semibold">
        Cover image
      </h2>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!busy) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`relative aspect-video overflow-hidden rounded-2xl border-2 ${dragging ? 'border-dashed border-violet bg-violet-soft' : 'border-line bg-night'}`}
      >
        {shown ? (
          <img
            src={shown}
            alt={`Cover of ${course.island_name}`}
            width={1280}
            height={720}
            className="h-full w-full animate-page object-cover"
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-moon">
            <Guardian guardian={course.guardian} size={56} decorative />
            <span className="px-3 text-center text-sm font-bold">
              {dragging ? 'Drop the image here' : 'No cover yet: drop an image or choose one'}
            </span>
          </div>
        )}
        {busy && (
          <div
            role="status"
            className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-night/60 font-bold text-white"
          >
            {phase.name === 'preparing'
              ? 'Preparing the image…'
              : phase.name === 'removing'
                ? 'Removing…'
                : `Uploading ${percent}%`}
            {phase.name === 'uploading' && (
              <div
                role="progressbar"
                aria-label="Cover upload"
                aria-valuenow={percent}
                aria-valuemin={0}
                aria-valuemax={100}
                className="h-2 w-2/3 overflow-hidden rounded-full bg-white/25"
              >
                <div
                  className="h-full bg-glow transition-[width]"
                  style={{ width: `${percent}%` }}
                />
              </div>
            )}
          </div>
        )}
      </div>
      {problem && (
        <p role="alert" className="m-0 text-sm font-bold text-ember-ink">
          {problem}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <label
          htmlFor={inputId}
          className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl bg-violet px-3 text-sm font-semibold text-white shadow-[0_4px_0_var(--color-violet-deep)] ${busy ? 'pointer-events-none opacity-55' : ''}`}
        >
          <ImagePlus aria-hidden="true" className="h-4 w-4" />
          {course.cover_path ? 'Replace image' : 'Choose image'}
        </label>
        <input
          ref={input}
          id={inputId}
          type="file"
          accept={COVER.types.join(',')}
          className="sr-only"
          disabled={busy}
          onChange={(e) => void choose(e.target.files?.[0])}
        />
        {course.cover_path && (
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => setConfirming(true)}>
            <Trash2 aria-hidden="true" className="h-4 w-4" />
            Remove
          </Button>
        )}
      </div>
      <p className="m-0 text-xs text-dusk">
        PNG, JPEG or WebP. It’s cropped to 16:9 and resized to {COVER.width}×{COVER.height} before
        upload.
      </p>
      <ConfirmDialog
        open={confirming}
        title="Remove the cover?"
        message="Learners will see the guardian instead."
        confirmLabel="Remove cover"
        onConfirm={() => void remove()}
        onClose={() => setConfirming(false)}
      />
    </section>
  );
}
