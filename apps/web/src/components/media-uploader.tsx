'use client';
import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { UploadSimpleIcon, XIcon } from '@phosphor-icons/react';
import { uploadImage, type UploadContext } from '@/lib/uploads';

type Entry = {
  key: string;
  file: File;
  preview: string;
  progress: number;
  mediaId?: string;
  error?: string;
};
export function MediaUploader({
  context,
  onChange,
}: {
  context: UploadContext;
  onChange: (ids: string[], busy: boolean) => void;
}) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [error, setError] = useState('');
  const entriesRef = useRef<Entry[]>([]);
  const previews = useRef<string[]>([]);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    const urls = previews.current;
    return () => {
      active.current = false;
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);
  function update(values: Entry[]) {
    if (!active.current) return;
    entriesRef.current = values;
    setEntries(values);
    onChange(
      values.flatMap((e) => (e.mediaId ? [e.mediaId] : [])),
      values.some((e) => !e.mediaId && !e.error),
    );
  }
  async function upload(entry: Entry) {
    if (!active.current) return;
    try {
      const mediaId = await uploadImage(entry.file, context, (progress) =>
        update(
          entriesRef.current.map((e) =>
            e.key === entry.key ? { ...e, progress } : e,
          ),
        ),
      );
      update(
        entriesRef.current.map((e) =>
          e.key === entry.key ? { ...e, mediaId, progress: 100 } : e,
        ),
      );
    } catch (failure) {
      update(
        entriesRef.current.map((e) =>
          e.key === entry.key
            ? {
                ...e,
                error:
                  failure instanceof Error ? failure.message : 'Upload failed.',
              }
            : e,
        ),
      );
    }
  }
  function select(files: FileList | null) {
    setError('');
    if (!files) return;
    const selected = [...files];
    if (entriesRef.current.length + selected.length > 5) {
      setError('Add no more than five images at a time.');
      return;
    }
    if (
      selected.some(
        (file) =>
          !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
          file.size > 10 * 1024 * 1024 ||
          file.size === 0,
      )
    ) {
      setError('Use JPEG, PNG or WebP images under 10 MB each.');
      return;
    }
    const added = selected.map((file) => {
      const preview = URL.createObjectURL(file);
      previews.current.push(preview);
      return { key: crypto.randomUUID(), file, preview, progress: 0 };
    });
    update([...entriesRef.current, ...added]);
    void (async () => {
      for (const entry of added) await upload(entry);
    })();
  }
  return (
    <div className="media-uploader">
      <label className="upload-target">
        <UploadSimpleIcon size={24} aria-hidden="true" />
        <span>Add photos</span>
        <small>JPEG, PNG or WebP · up to 5 photos · 10 MB each</small>
        <input
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp"
          aria-label={
            context.kind === 'AFTER' ? 'After-fix photos' : 'Issue photos'
          }
          onChange={(e) => {
            select(e.currentTarget.files);
            e.currentTarget.value = '';
          }}
        />
      </label>
      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}
      <ul className="upload-list">
        {entries.map((entry) => (
          <li key={entry.key}>
            <Image
              src={entry.preview}
              alt={`Selected photo ${entry.file.name}`}
              width={76}
              height={64}
              unoptimized
            />
            <div>
              <strong>{entry.file.name}</strong>
              {entry.error ? (
                <>
                  <p role="alert">{entry.error}</p>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => {
                      const retry = { ...entry };
                      delete retry.error;
                      update(
                        entriesRef.current.map((e) =>
                          e.key === entry.key ? retry : e,
                        ),
                      );
                      void upload(retry);
                    }}
                  >
                    Retry upload
                  </button>
                </>
              ) : entry.mediaId ? (
                <p>
                  {context.kind === 'AFTER'
                    ? 'Added to repair evidence'
                    : 'Ready to attach'}
                </p>
              ) : (
                <>
                  <progress
                    max={100}
                    value={entry.progress}
                    aria-label={`Uploading ${entry.file.name}`}
                  />
                  <p>
                    {entry.progress >= 90
                      ? 'Validating image…'
                      : `Uploading ${entry.progress}%`}
                  </p>
                </>
              )}
            </div>
            {(context.kind !== 'AFTER' || !entry.mediaId) && (
              <button
                type="button"
                className="icon-button"
                aria-label={`Remove ${entry.file.name}`}
                onClick={() =>
                  update(entriesRef.current.filter((e) => e.key !== entry.key))
                }
              >
                <XIcon size={18} />
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
