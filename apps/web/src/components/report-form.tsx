'use client';
import { useRef, useState } from 'react';
import Link from 'next/link';
import { z } from 'zod';
import {
  createIssueSchema,
  createdIssueSchema,
  categories,
  categoryLabels,
} from '@civiq/shared';
import { accountRequest, AccountError, friendlyError } from '@/lib/account-api';
import { useAccount } from '@/lib/use-account';
import { fieldMessages } from '@/lib/field-messages';
import { MediaUploader } from './media-uploader';
import { IssueMap } from './issue-map';

const guestSchema = z.object({
  data: z.object({ token: z.string(), expiresAt: z.string() }),
});
type Category = (typeof categories)[number];
export function ReportForm({
  initialCategory = 'ROADS',
}: {
  initialCategory?: Category;
}) {
  const { session, loading, error: accountError } = useAccount();
  const [mode, setMode] = useState<'guest' | 'account'>('account');
  const [guest, setGuest] = useState('');
  const [startingGuest, setStartingGuest] = useState(false);
  const [mediaIds, setMediaIds] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [location, setLocation] = useState({ longitude: '', latitude: '' });
  const [mapOpen, setMapOpen] = useState(false);
  const [error, setError] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const key = useRef('');
  const [created, setCreated] = useState<
    z.infer<typeof createdIssueSchema>['data'] | null
  >(null);
  const [copied, setCopied] = useState(false);
  // Bumping this remounts the form, clearing every typed value and upload.
  const [formKey, setFormKey] = useState(0);
  function resetForm() {
    key.current = '';
    setFields({});
    setError('');
    setMediaIds([]);
    setUploading(false);
    setLocation({ longitude: '', latitude: '' });
    setMapOpen(false);
    setCopied(false);
    setCreated(null);
    setFormKey((n) => n + 1);
  }
  async function startGuest() {
    setStartingGuest(true);
    setError('');
    try {
      const value = guestSchema.parse(
        await accountRequest('guest-sessions', {
          method: 'POST',
          body: {},
          ...(session ? { csrfToken: session.csrfToken } : {}),
        }),
      );
      // A new guest session is a fresh report: nothing from the previous one
      // (text, photos, location or the duplicate-submission key) carries over.
      resetForm();
      setGuest(value.data.token);
      setMode('guest');
    } catch (failure) {
      setError(friendlyError(failure, 'Unable to start guest reporting.'));
    } finally {
      setStartingGuest(false);
    }
  }
  function locate() {
    setError('');
    if (!navigator.geolocation) {
      setError('Location access is unavailable. Enter coordinates manually.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) =>
        setLocation({
          longitude: position.coords.longitude.toFixed(6),
          latitude: position.coords.latitude.toFixed(6),
        }),
      () =>
        setError(
          'Location access was declined or unavailable. Enter coordinates manually or choose a point on the map.',
        ),
      { timeout: 10_000, maximumAge: 60000 },
    );
  }
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setFields({});
    const data = new FormData(event.currentTarget);
    const parsed = createIssueSchema.safeParse({
      title: data.get('title'),
      description: data.get('description'),
      category: data.get('category'),
      addressText: data.get('addressText'),
      location: {
        type: 'Point',
        coordinates: [
          location.longitude === '' ? null : Number(location.longitude),
          location.latitude === '' ? null : Number(location.latitude),
        ],
      },
      mediaIds,
      consent: data.get('consent') === 'on',
    });
    if (!parsed.success) {
      setFields(
        fieldMessages(
          parsed.error.issues.map((i) => ({
            path: i.path.join('.'),
            message: i.message,
          })),
        ),
      );
      setError(
        'Check the report details, location, photos and privacy acknowledgement.',
      );
      return;
    }
    if (uploading || pending) return;
    setPending(true);
    if (!key.current) key.current = crypto.randomUUID();
    try {
      const value = createdIssueSchema.parse(
        await accountRequest('issues', {
          method: 'POST',
          body: parsed.data,
          idempotencyKey: key.current,
          ...(session ? { csrfToken: session.csrfToken } : {}),
          ...(mode === 'guest' ? { guestToken: guest } : {}),
        }),
      );
      setCreated(value.data);
    } catch (failure) {
      setError(friendlyError(failure, 'Unable to submit the report.'));
      if (failure instanceof AccountError)
        setFields(fieldMessages(failure.details));
    } finally {
      setPending(false);
    }
  }
  if (created)
    return (
      <section className="success-panel">
        <h1>Report received.</h1>
        <p>
          Your reference is <strong>{created.publicId}</strong>. It is waiting
          for triage and assignment.
        </p>
        {created.trackingToken && (
          <div className="notice">
            <h2>Save your private tracking key</h2>
            <p>
              This key gives access to your private tracking and verification
              actions. Save it now; it is not recoverable without this reporting
              session. Never share it publicly.
            </p>
            <code className="tracking-secret">{created.trackingToken}</code>
            <button
              className="button button-outline"
              onClick={() => {
                void navigator.clipboard
                  .writeText(created.trackingToken!)
                  .then(() => setCopied(true))
                  .catch(() =>
                    setError(
                      'Copy is unavailable. Select and save the key manually.',
                    ),
                  );
              }}
            >
              {copied ? 'Copied' : 'Copy tracking key'}
            </button>
          </div>
        )}
        <Link
          className="button button-lime"
          href={`/issues/${created.publicId}${created.trackingToken ? `#token=${created.trackingToken}` : ''}`}
        >
          Track your report
        </Link>
        <button
          type="button"
          className="button button-outline"
          onClick={() => {
            resetForm();
            if (mode === 'guest') {
              setGuest('');
              setMode('account');
            }
          }}
        >
          Report another issue
        </button>
        {error && <p role="alert">{error}</p>}
      </section>
    );
  const ready =
    !loading &&
    ((mode === 'account' && session?.user.role === 'CITIZEN') ||
      (mode === 'guest' && !!guest));
  const locationInvalid = Object.keys(fields).some((k) =>
    k.startsWith('location'),
  );
  const longitude = Number(location.longitude),
    latitude = Number(location.latitude);
  const selected: [number, number] | null =
    location.longitude !== '' &&
    location.latitude !== '' &&
    Number.isFinite(longitude) &&
    Math.abs(longitude) <= 180 &&
    Math.abs(latitude) <= 90
      ? [longitude, latitude]
      : null;
  return (
    <section>
      <div className="page-heading">
        <span className="section-kicker">Your neighborhood, your say</span>
        <h1>What needs attention?</h1>
        <p>
          Add a photo, tell us where it is and explain the issue. Reporter
          details stay private; the report and cleaned evidence are public.
        </p>
      </div>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      {accountError && (
        <p role="alert" className="form-error">
          {accountError}
        </p>
      )}
      <div className="report-mode panel">
        <h2>How would you like to report?</h2>
        <p className="report-mode-help">
          No account needed: guests get a private tracking key to follow the
          report. Signed-in residents see all their reports in one place.
        </p>
        {loading ? (
          <p role="status">Checking your account…</p>
        ) : (
          <div className="button-row">
            {session?.user.role === 'CITIZEN' ? (
              <button
                className={`button ${mode === 'account' ? 'button-lime' : 'button-outline'}`}
                onClick={() => {
                  if (mode !== 'account') {
                    setMode('account');
                    setMediaIds([]);
                  }
                }}
              >
                As {session.user.name}
              </button>
            ) : session ? (
              <p className="report-mode-help">
                You are signed in with a staff account, which cannot submit
                reports. Continue as a guest, or sign in with a resident
                account.
              </p>
            ) : (
              <Link
                className="button button-outline"
                href="/sign-in?next=%2Freport"
              >
                Sign in to report
              </Link>
            )}
            <button
              className={`button ${
                mode === 'guest' || session?.user.role !== 'CITIZEN'
                  ? 'button-lime'
                  : 'button-outline'
              }`}
              disabled={startingGuest}
              onClick={startGuest}
            >
              {startingGuest
                ? 'Starting…'
                : mode === 'guest'
                  ? 'Restart guest report'
                  : 'Continue as guest'}
            </button>
          </div>
        )}
      </div>
      <form key={formKey} onSubmit={submit} noValidate className="report-form">
        <fieldset disabled={!ready || pending}>
          <legend className="sr-only">Report details</legend>
          <div className="report-grid">
            <div className="panel">
              <h2>The issue</h2>
              <div className="field">
                <label htmlFor="title">Short title</label>
                <input
                  id="title"
                  name="title"
                  maxLength={140}
                  required
                  aria-invalid={!!fields.title}
                  aria-describedby={fields.title ? 'title-error' : undefined}
                  placeholder="For example, damaged footpath near the library"
                />
                {fields.title && (
                  <p id="title-error" className="field-error">
                    {fields.title}
                  </p>
                )}
              </div>
              <div className="field">
                <label htmlFor="category">Category</label>
                <select
                  id="category"
                  name="category"
                  defaultValue={initialCategory}
                >
                  {categories.map((c) => (
                    <option value={c} key={c}>
                      {categoryLabels[c]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="description">What happened?</label>
                <textarea
                  id="description"
                  name="description"
                  minLength={10}
                  maxLength={3000}
                  rows={5}
                  required
                  aria-invalid={!!fields.description}
                  aria-describedby={`description-help${fields.description ? ' description-error' : ''}`}
                />
                <small id="description-help">
                  Describe the public issue. Do not include phone numbers,
                  personal details or faces.
                </small>
                {fields.description && (
                  <p id="description-error" className="field-error">
                    {fields.description}
                  </p>
                )}
              </div>
              <h3>Before photos</h3>
              <p className="field-help">
                At least one photo is required. Uploaded photos are validated
                and stripped of metadata.
              </p>
              <MediaUploader
                key={`${mode}:${guest}`}
                context={{
                  kind: 'BEFORE',
                  ...(session ? { csrfToken: session.csrfToken } : {}),
                  ...(mode === 'guest' ? { guestToken: guest } : {}),
                }}
                onChange={(ids, busy) => {
                  setMediaIds(ids);
                  setUploading(busy);
                }}
              />
              {fields.mediaIds && (
                <p className="field-error">{fields.mediaIds}</p>
              )}
            </div>
            <div className="panel">
              <h2>Where is it?</h2>
              <div className="field">
                <label htmlFor="addressText">Address or landmark</label>
                <input
                  id="addressText"
                  name="addressText"
                  required
                  maxLength={300}
                  placeholder="A nearby public landmark or street"
                  aria-invalid={!!fields.addressText}
                  aria-describedby={
                    fields.addressText ? 'address-error' : undefined
                  }
                />
                {fields.addressText && (
                  <p id="address-error" className="field-error">
                    {fields.addressText}
                  </p>
                )}
              </div>
              <div className="coordinate-fields">
                <div className="field">
                  <label htmlFor="longitude">Longitude</label>
                  <input
                    id="longitude"
                    type="number"
                    min={-180}
                    max={180}
                    step="any"
                    value={location.longitude}
                    onChange={(e) =>
                      setLocation({ ...location, longitude: e.target.value })
                    }
                    required
                    aria-invalid={locationInvalid}
                    aria-describedby={
                      locationInvalid ? 'location-error' : undefined
                    }
                  />
                </div>
                <div className="field">
                  <label htmlFor="latitude">Latitude</label>
                  <input
                    id="latitude"
                    type="number"
                    min={-90}
                    max={90}
                    step="any"
                    value={location.latitude}
                    onChange={(e) =>
                      setLocation({ ...location, latitude: e.target.value })
                    }
                    required
                    aria-invalid={locationInvalid}
                    aria-describedby={
                      locationInvalid ? 'location-error' : undefined
                    }
                  />
                </div>
              </div>
              {locationInvalid && (
                <p id="location-error" className="field-error">
                  Enter a valid longitude and latitude or choose a point on the
                  map.
                </p>
              )}
              <div className="button-row">
                <button
                  type="button"
                  className="button button-outline"
                  onClick={locate}
                >
                  Use my location
                </button>
                <button
                  type="button"
                  className="text-button"
                  onClick={() => setMapOpen(!mapOpen)}
                >
                  {mapOpen ? 'Hide map' : 'Choose on map'}
                </button>
              </div>
              {mapOpen && (
                <IssueMap
                  selected={selected}
                  onPick={(point) =>
                    setLocation({
                      longitude: String(point[0]),
                      latitude: String(point[1]),
                    })
                  }
                />
              )}
              <p className="privacy-note">
                Only an approximate location appears publicly. Your exact
                coordinates and address are shared with authorized staff.
              </p>
            </div>
          </div>
          <div className="panel report-review">
            <h2>Review and send</h2>
            <p>
              Check that the location is correct and the photos show the issue
              clearly. Reports are routed manually until the pilot jurisdiction
              is configured. Civiq is not an emergency service.
            </p>
            <label className="checkbox-label">
              <input
                type="checkbox"
                name="consent"
                required
                aria-invalid={!!fields.consent}
                aria-describedby={fields.consent ? 'consent-error' : undefined}
              />{' '}
              I understand that the description and photos will be public and I
              have removed personal information.
            </label>
            {fields.consent && (
              <p id="consent-error" className="field-error">
                Confirm you have removed personal information before sending.
              </p>
            )}
            <button
              className="button button-lime"
              type="submit"
              disabled={pending || uploading || !ready}
            >
              {pending
                ? 'Submitting…'
                : uploading
                  ? 'Wait for image validation…'
                  : 'Submit report'}
            </button>
          </div>
        </fieldset>
      </form>
    </section>
  );
}
