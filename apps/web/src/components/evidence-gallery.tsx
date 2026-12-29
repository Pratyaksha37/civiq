'use client';
import { useEffect, useState } from 'react';
import Image from 'next/image';
import type { IssueDetail } from '@civiq/shared';

function Evidence({
  item,
  token,
}: {
  item: IssueDetail['media'][number];
  token?: string;
}) {
  const [source, setSource] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let disposed = false;
    let url = '';
    const controller = new AbortController();
    fetch(item.url, {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: token ? { 'X-Issue-Token': token } : {},
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok) throw new Error('Evidence could not be loaded.');
        return response.blob();
      })
      .then((blob) => {
        url = URL.createObjectURL(blob);
        if (!disposed) setSource(url);
      })
      .catch((failure: unknown) => {
        if (!disposed)
          setError(
            failure instanceof Error
              ? failure.message
              : 'Evidence unavailable.',
          );
      });
    return () => {
      disposed = true;
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [item.url, token]);
  return (
    <figure className="evidence-photo">
      {source ? (
        <a
          href={source}
          target="_blank"
          rel="noreferrer"
          aria-label={`Open ${item.kind === 'BEFORE' ? 'before' : 'after-fix'} evidence full size`}
        >
          <Image
            src={source}
            alt={
              item.kind === 'BEFORE'
                ? 'Issue before repair'
                : 'After-fix repair evidence'
            }
            width={800}
            height={600}
            unoptimized
          />
        </a>
      ) : (
        <p role="status">{error || 'Loading evidence…'}</p>
      )}
      <figcaption>
        {item.kind === 'BEFORE' ? 'Before' : 'After repair'}
      </figcaption>
    </figure>
  );
}
export function EvidenceGallery({
  media,
  token,
}: {
  media: IssueDetail['media'];
  token?: string;
}) {
  return (
    <div className="evidence-gallery">
      {media.map((item) => (
        <Evidence key={item.id} item={item} {...(token ? { token } : {})} />
      ))}
    </div>
  );
}
