'use client';

import { useSyncExternalStore, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { fieldMessages } from '@/lib/field-messages';
import {
  registerSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
} from '@civiq/shared';
import { accountRequest, AccountError, friendlyError } from '@/lib/account-api';
import {
  ArrowRightIcon,
  CheckCircleIcon,
  EnvelopeSimpleIcon,
  EyeIcon,
  EyeSlashIcon,
  LockKeyIcon,
  ShieldCheckIcon,
  UserIcon,
  CircleNotchIcon,
} from '@phosphor-icons/react';

type Mode = 'register' | 'login' | 'forgot' | 'reset';
function subscribeToHash(listener: () => void) {
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
}
const readResetToken = () =>
  new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '';
const copy = {
  register: {
    title: 'Create your account',
    description:
      'Follow every report you make in one place, get progress updates and confirm repairs.',
    action: 'Create account',
  },
  login: {
    title: 'Sign in to Civiq',
    description: 'Pick up where you left off with the reports you follow.',
    action: 'Sign in',
  },
  forgot: {
    title: 'Reset your password',
    description: 'Enter your email to request a password reset link.',
    action: 'Send reset link',
  },
  reset: {
    title: 'Choose a new password',
    description: 'Use a strong password you do not use elsewhere.',
    action: 'Update password',
  },
};

// Only same-site paths are accepted, so a crafted link cannot send people to
// another website after they sign in.
function safeNext(next: string | null) {
  if (!next || !next.startsWith('/') || next.startsWith('//'))
    return '/account';
  if (
    next.includes('\\') ||
    /^\/(sign-in|register|forgot-password|reset-password)\b/.test(next)
  )
    return '/account';
  return next;
}
export function AuthForm({ mode }: { mode: Mode }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [visible, setVisible] = useState<Record<string, boolean>>({});
  const token = useSyncExternalStore(subscribeToHash, readResetToken, () => '');
  const checkedToken = useSyncExternalStore(
    subscribeToHash,
    () => true,
    () => false,
  );

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError('');
    setFields({});
    setSuccess('');
    const data = new FormData(event.currentTarget);
    const values = {
      ...(mode === 'register' ? { name: data.get('name') } : {}),
      ...(mode !== 'reset' ? { email: data.get('email') } : {}),
      ...(mode !== 'forgot' ? { password: data.get('password') } : {}),
      ...(mode === 'reset' ? { token } : {}),
    };
    const schema = {
      register: registerSchema,
      login: loginSchema,
      forgot: forgotPasswordSchema,
      reset: resetPasswordSchema,
    }[mode];
    const parsed = schema.safeParse(values);
    if (!parsed.success) {
      setFields(
        fieldMessages(
          parsed.error.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          })),
          mode === 'login' ? { password: 'Enter your password.' } : {},
        ),
      );
      setError('Please check the highlighted fields.');
      return;
    }
    if (
      (mode === 'register' || mode === 'reset') &&
      data.get('password') !== data.get('confirmation')
    ) {
      setFields({ confirmation: 'The passwords do not match.' });
      setError('Please check the highlighted fields.');
      return;
    }
    setPending(true);
    try {
      const path = {
        register: 'register',
        login: 'login',
        forgot: 'forgot-password',
        reset: 'reset-password',
      }[mode];
      await accountRequest(`auth/${path}`, {
        method: 'POST',
        body: parsed.data,
      });
      if (mode === 'login') {
        router.replace(
          safeNext(new URLSearchParams(window.location.search).get('next')),
        );
        router.refresh();
      } else if (mode === 'register')
        setSuccess('Your account is ready. You can now sign in.');
      else if (mode === 'forgot')
        setSuccess(
          'If an active account matches that email, a password reset link will be sent.',
        );
      else {
        window.history.replaceState(null, '', '/reset-password');
        setSuccess(
          'Your password has been updated. Sign in with your new password.',
        );
      }
    } catch (failure) {
      setError(friendlyError(failure, 'Please try again.'));
      if (failure instanceof AccountError)
        setFields(
          fieldMessages(
            failure.details,
            mode === 'login' ? { password: 'Enter your password.' } : {},
          ),
        );
    } finally {
      setPending(false);
    }
  }

  const field = (
    name: string,
    label: string,
    type: string,
    autocomplete: string,
  ) => {
    const InputIcon =
      name === 'name'
        ? UserIcon
        : name === 'email'
          ? EnvelopeSimpleIcon
          : LockKeyIcon;
    const password = type === 'password';
    return (
      <div className="field" key={name}>
        <div className="label-row">
          <label htmlFor={name}>{label}</label>
          {mode === 'login' && name === 'password' && (
            <Link href="/forgot-password">Forgot password?</Link>
          )}
        </div>
        <div className={`input-wrap ${password ? 'has-toggle' : ''}`}>
          <InputIcon className="input-leading" size={18} aria-hidden="true" />
          <input
            id={name}
            name={name}
            type={password && visible[name] ? 'text' : type}
            placeholder={
              name === 'name'
                ? 'Your full name'
                : name === 'email'
                  ? 'you@example.com'
                  : name === 'confirmation'
                    ? 'Enter your password again'
                    : 'Enter your password'
            }
            autoComplete={autocomplete}
            required
            maxLength={name === 'name' ? 100 : name === 'email' ? 254 : 128}
            aria-invalid={!!fields[name]}
            aria-describedby={
              fields[name]
                ? `${name}-error`
                : name === 'password' && mode !== 'login'
                  ? 'password-help'
                  : undefined
            }
          />
          {password && (
            <button
              type="button"
              className="password-toggle"
              aria-label={`${visible[name] ? 'Hide' : 'Show'} ${name === 'confirmation' ? 'confirm password' : 'password'}`}
              aria-pressed={!!visible[name]}
              onClick={() =>
                setVisible((current) => ({
                  ...current,
                  [name]: !current[name],
                }))
              }
            >
              {visible[name] ? (
                <EyeSlashIcon size={19} aria-hidden="true" />
              ) : (
                <EyeIcon size={19} aria-hidden="true" />
              )}
            </button>
          )}
        </div>
        {fields[name] && (
          <p className="field-error" id={`${name}-error`}>
            {fields[name]}
          </p>
        )}
      </div>
    );
  };
  return (
    <section className="auth-panel" aria-labelledby="auth-title">
      <h1 id="auth-title">{copy[mode].title}</h1>
      <p className="form-intro">{copy[mode].description}</p>
      {success ? (
        <div role="status" className="form-success">
          <CheckCircleIcon size={32} aria-hidden="true" />
          <p>{success}</p>
          <Link href="/sign-in">Go to sign in</Link>
        </div>
      ) : (
        <>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          {mode === 'reset' && checkedToken && !token ? (
            <p role="alert">
              This reset link is missing or has already been used.{' '}
              <Link href="/forgot-password">Request a new link</Link>.
            </p>
          ) : (
            <form onSubmit={submit} noValidate>
              <fieldset disabled={pending}>
                <legend className="sr-only">{copy[mode].title}</legend>
                {mode === 'register' &&
                  field('name', 'Your name', 'text', 'name')}
                {mode !== 'reset' &&
                  field('email', 'Email address', 'email', 'email')}
                {mode !== 'forgot' &&
                  field(
                    'password',
                    mode === 'reset' ? 'New password' : 'Password',
                    'password',
                    mode === 'login' ? 'current-password' : 'new-password',
                  )}
                {(mode === 'register' || mode === 'reset') && (
                  <>
                    <p id="password-help" className="field-help">
                      Use 12 to 128 characters. Spaces and passphrases are
                      welcome.
                    </p>
                    {field(
                      'confirmation',
                      'Confirm password',
                      'password',
                      'new-password',
                    )}
                  </>
                )}
                <button
                  className="button"
                  type="submit"
                  disabled={pending || (mode === 'reset' && !checkedToken)}
                >
                  <span>{pending ? 'Please wait…' : copy[mode].action}</span>
                  {pending ? (
                    <CircleNotchIcon
                      className="loading-icon"
                      size={18}
                      aria-hidden="true"
                    />
                  ) : (
                    <ArrowRightIcon size={18} aria-hidden="true" />
                  )}
                </button>
              </fieldset>
            </form>
          )}
        </>
      )}
      {!success && (mode === 'login' || mode === 'register') && (
        <>
          <p className="form-divider">or</p>
          <Link className="button button-outline auth-guest" href="/report">
            Report an issue without an account
          </Link>
        </>
      )}
      {!success && (
        <div className="auth-links">
          {mode === 'login' ? (
            <p>
              New to Civiq? <Link href="/register">Create an account</Link>
            </p>
          ) : mode === 'register' ? (
            <p>
              Already have an account? <Link href="/sign-in">Sign in</Link>
            </p>
          ) : (
            <Link href="/sign-in">Back to sign in</Link>
          )}
        </div>
      )}
      <p className="form-privacy">
        <ShieldCheckIcon size={16} aria-hidden="true" />
        Your name and email are never shown publicly.
      </p>
    </section>
  );
}
