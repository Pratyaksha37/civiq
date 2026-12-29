'use client';
import { useRef, useState } from 'react';
import { z } from 'zod';
import { accountRequest, AccountError, friendlyError } from '@/lib/account-api';

export function ActionForm({
  path,
  csrfToken,
  issueToken,
  method = 'POST',
  label,
  build,
  children,
  onSuccess,
  confirm = 'Save this change and record it in the audit trail?',
  disabled = false,
}: {
  path: string;
  csrfToken?: string | undefined;
  issueToken?: string | undefined;
  method?: 'POST' | 'PATCH';
  label: string;
  build: (data: FormData) => unknown;
  children: React.ReactNode;
  onSuccess: () => void | Promise<void>;
  confirm?: string;
  disabled?: boolean;
}) {
  const [error, setError] = useState('');
  const form = useRef<HTMLFormElement>(null);
  const [pending, setPending] = useState(false);
  const [proposal, setProposal] = useState<{ body: unknown } | null>(null);
  async function commit() {
    if (!proposal || pending) return;
    setPending(true);
    setError('');
    try {
      await accountRequest(path, {
        method,
        body: proposal.body,
        ...(csrfToken ? { csrfToken } : {}),
        ...(issueToken ? { issueToken } : {}),
      });
      setProposal(null);
      form.current?.reset();
      await onSuccess();
    } catch (failure) {
      setError(
        failure instanceof AccountError && failure.details.length
          ? `${failure.message} ${failure.details.map((d) => `${d.path}: ${d.message}`).join(' ')}`
          : friendlyError(failure, 'Unable to save the change.'),
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <form
      ref={form}
      className="action-form"
      onSubmit={(event) => {
        event.preventDefault();
        setError('');
        try {
          setProposal({ body: build(new FormData(event.currentTarget)) });
        } catch (failure) {
          setError(
            failure instanceof z.ZodError
              ? failure.issues
                  .map((i) => `${i.path.join('.')}: ${i.message}`)
                  .join(' ')
              : 'Check the form fields.',
          );
        }
      }}
    >
      <fieldset disabled={pending || disabled}>
        <legend className="sr-only">{label}</legend>
        {children}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {proposal ? (
          <div
            className="notice confirmation"
            role="group"
            aria-label={`Confirm ${label.toLowerCase()}`}
          >
            <p>{confirm}</p>
            <div className="button-row">
              <button
                type="button"
                className="button button-lime"
                disabled={pending}
                onClick={commit}
              >
                {pending ? 'Saving…' : 'Confirm change'}
              </button>
              <button
                type="button"
                className="text-button"
                onClick={() => setProposal(null)}
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <button
            type="submit"
            className="button button-lime"
            disabled={disabled}
          >
            {label}
          </button>
        )}
      </fieldset>
    </form>
  );
}
