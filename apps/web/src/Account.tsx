import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { requestMagicLink, registerPromotor, verifyMagicLink } from './api';
import { useLanguage } from './i18n';

export function LoginChoice() {
  const { t } = useLanguage();
  return (
    <section className="login-choice" aria-labelledby="login-choice-title">
      <div className="auth-head">
        <p className="hero-tag auth-tag">{t.loginTag}</p>
        <h1 id="login-choice-title">{t.loginTitle}</h1>
        <p className="meta">{t.loginSubtitle}</p>
      </div>
      <div className="login-choice-grid">
        <article className="panel login-option">
          <p className="eyebrow">{t.loginBuyerEyebrow}</p>
          <h2>{t.loginBuyerTitle}</h2>
          <p className="meta">{t.loginBuyerBody}</p>
          <a className="button" href="/buyer/login">
            {t.loginBuyerTitle}
          </a>
        </article>
        <article className="panel login-option">
          <p className="eyebrow">Promotor</p>
          <h2>{t.loginPromotorTitle}</h2>
          <p className="meta">{t.loginPromotorBody}</p>
          <a className="button" href="/promotor">
            {t.loginPromotorTitle}
          </a>
        </article>
      </div>
      <p className="meta login-choice-foot">
        {t.loginNoAccount} <a href="/promotor/register">{t.registerPromotorLink}</a>
      </p>
    </section>
  );
}

export function PromotorRegister() {
  const { t } = useLanguage();
  const [name, setName] = useState('');
  const [organization, setOrganization] = useState('');
  const [contactWa, setContactWa] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await registerPromotor({ name, organization, contact_wa: contactWa, email, password });
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.errorFallback);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <section className="panel narrow-panel">
        <h1>{t.registerDoneTitle}</h1>
        <p>{t.registerDoneBody}</p>
        <p>
          <a href="/">{t.registerBack}</a>
        </p>
      </section>
    );
  }

  return (
    <section className="panel narrow-panel">
      <h1>{t.registerTitle}</h1>
      <form onSubmit={submit} className="stack">
        <label>
          {t.registerName}
          <input value={name} onChange={(e) => setName(e.target.value)} required />
        </label>
        <label>
          {t.registerOrg}
          <input value={organization} onChange={(e) => setOrganization(e.target.value)} required />
        </label>
        <label>
          {t.registerContactWa}
          <input
            type="tel"
            autoComplete="tel"
            placeholder={t.registerContactWaPlaceholder}
            value={contactWa}
            onChange={(e) => setContactWa(e.target.value)}
            required
          />
        </label>
        <label>
          Email
          <input
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </label>
        <label>
          {t.registerPassword}
          <input
            type="password"
            autoComplete="new-password"
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </label>
        <button type="submit" disabled={busy}>
          {busy ? t.registerBusy : t.registerSubmit}
        </button>
        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}
      </form>
      <p className="meta">
        {t.registerHasAccount} <a href="/promotor">{t.registerLoginLink}</a>
      </p>
    </section>
  );
}

export function BuyerLogin() {
  const { t } = useLanguage();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [devLink, setDevLink] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    setDevLink('');
    try {
      const result = await requestMagicLink(email);
      setMessage(t.magicLinkSent);
      if (result.dev_link) setDevLink(result.dev_link);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.errorFallback);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel narrow-panel">
      <h1>{t.loginBuyerTitle}</h1>
      <p className="meta">{t.buyerLoginSubtitle}</p>
      <form onSubmit={submit} className="stack">
        <label>
          Email
          <input
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </label>
        <button type="submit" disabled={busy}>
          {busy ? t.sending : t.sendMagicLink}
        </button>
        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}
        {message && (
          <div className="notice" role="status">
            <p>{message}</p>
            {devLink && (
              <p>
                {t.devMode} <a href={devLink}>{t.openMagicLink}</a>
              </p>
            )}
          </div>
        )}
      </form>
    </section>
  );
}

export function BuyerVerify({ token }: { token: string }) {
  const { t } = useLanguage();
  const [status, setStatus] = useState<'loading' | 'done' | 'error'>('loading');
  const [message, setMessage] = useState('');
  // StrictMode memanggil effect dua kali di dev; token sekali pakai jadi hanya boleh dikirim sekali.
  const startedFor = useRef<string | null>(null);

  useEffect(() => {
    if (startedFor.current === token) return;
    startedFor.current = token;
    verifyMagicLink(token)
      .then((result) => {
        setMessage(t.verifySent(result.buyer.email));
        setStatus('done');
      })
      .catch((err) => {
        setMessage(err instanceof Error ? err.message : t.errorFallback);
        setStatus('error');
      });
  }, [token, t]);

  return (
    <section className="panel narrow-panel">
      <h1>{t.loginBuyerTitle}</h1>
      {status === 'loading' ? (
        <p role="status">{t.verifyChecking}</p>
      ) : (
        <>
          <p className={status === 'error' ? 'error-text' : ''} role={status === 'error' ? 'alert' : 'status'}>
            {message}
          </p>
          <p>
            {status === 'done' && <a href="/buyer/tickets">{t.viewMyTickets}</a>}
            {status === 'error' && (
              <a href="/buyer/login">{t.requestNewLink}</a>
            )}
          </p>
          <p>
            <a href="/">{t.registerBack}</a>
          </p>
        </>
      )}
    </section>
  );
}
