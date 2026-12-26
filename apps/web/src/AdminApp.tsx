import { useCallback, useState } from 'react';
import type { FormEvent } from 'react';
import { Admin } from './Admin';
import { getToken, login, setToken } from './api';

export function AdminApp() {
  const [token, setTokenState] = useState(getToken());
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleLogout = useCallback(() => {
    setToken(null);
    setTokenState(null);
    setEmail('');
    setPassword('');
    setError('');
  }, []);

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await login(email, password);
      setToken(result.token);
      setTokenState(result.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal masuk');
    } finally {
      setBusy(false);
    }
  }

  if (!token) {
    return (
      <main className="page narrow">
        <p className="brand">Ivento</p>
        <h1>Masuk admin</h1>
        <form onSubmit={handleLogin} className="panel stack">
          <label>
            Email
            <input
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </label>
          <label>
            Password
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </label>
          <button type="submit" disabled={busy}>
            {busy ? 'Memeriksa...' : 'Masuk'}
          </button>
          {error && (
            <p className="error-text" role="alert">
              {error}
            </p>
          )}
          <a href="/">Kembali ke daftar event</a>
        </form>
      </main>
    );
  }

  return <Admin key={token} token={token} onLogout={handleLogout} />;
}
