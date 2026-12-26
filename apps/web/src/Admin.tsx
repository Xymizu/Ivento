import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError, createEvent, listEvents } from './api';
import type { AdminEvent } from './api';
import { EventCard } from './EventCard';

type Props = { token: string; onLogout: () => void };

export function Admin({ token, onLogout }: Props) {
  const [events, setEvents] = useState<AdminEvent[] | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  const describeError = useCallback(
    (err: unknown, fallback: string) => {
      if (err instanceof ApiError && err.status === 401) {
        onLogout();
        return 'Sesi berakhir. Silakan masuk lagi.';
      }
      return err instanceof Error ? err.message : fallback;
    },
    [onLogout],
  );

  useEffect(() => {
    let cancelled = false;
    listEvents(token)
      .then((data) => {
        if (!cancelled) setEvents(data);
      })
      .catch((err) => {
        if (!cancelled) setError(describeError(err, 'Gagal memuat event'));
      });
    return () => {
      cancelled = true;
    };
  }, [token, attempt, describeError]);

  const retry = () => {
    setError('');
    setEvents(null);
    setAttempt((n) => n + 1);
  };

  const replaceEvent = (updated: AdminEvent) =>
    setEvents((list) => list?.map((e) => (e.id === updated.id ? updated : e)) ?? list);

  return (
    <div className="page">
      <header className="topbar">
        <div>
          <p className="brand">Ivento</p>
          <h1>Kelola event</h1>
        </div>
        <button type="button" className="ghost" onClick={onLogout}>
          Keluar
        </button>
      </header>

      <main>
        <CreateEventForm
          token={token}
          describeError={describeError}
          onCreated={(created) => setEvents((list) => [...(list ?? []), created])}
        />

        <section aria-labelledby="event-list-title" className="section">
          <h2 id="event-list-title">Daftar event</h2>

          {error ? (
            <div className="notice error" role="alert">
              <p>Gagal memuat event: {error}</p>
              <button type="button" onClick={retry}>
                Coba lagi
              </button>
            </div>
          ) : events === null ? (
            <p role="status">Memuat event...</p>
          ) : events.length === 0 ? (
            <p className="empty">Belum ada event. Buat event pertama lewat formulir di atas.</p>
          ) : (
            <div className="event-list">
              {events.map((event) => (
                <EventCard
                  key={event.id}
                  token={token}
                  event={event}
                  describeError={describeError}
                  onChanged={replaceEvent}
                  onDeleted={() => setEvents((list) => list?.filter((e) => e.id !== event.id) ?? list)}
                />
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

type CreateProps = {
  token: string;
  describeError: (err: unknown, fallback: string) => string;
  onCreated: (event: AdminEvent) => void;
};

function CreateEventForm({ token, describeError, onCreated }: CreateProps) {
  const [name, setName] = useState('');
  const [venue, setVenue] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [posterUrl, setPosterUrl] = useState('');
  const [published, setPublished] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const created = await createEvent(token, {
        name,
        venue,
        starts_at: new Date(startsAt).toISOString(),
        poster_url: posterUrl.trim() || null,
        published,
      });
      onCreated(created);
      setName('');
      setVenue('');
      setStartsAt('');
      setPosterUrl('');
      setPublished(false);
    } catch (err) {
      setError(describeError(err, 'Gagal membuat event'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="create-event-title" className="panel">
      <h2 id="create-event-title">Event baru</h2>
      <form onSubmit={submit} className="grid">
        <label>
          Nama event
          <input value={name} onChange={(e) => setName(e.target.value)} required />
        </label>
        <label>
          Lokasi
          <input value={venue} onChange={(e) => setVenue(e.target.value)} required />
        </label>
        <label>
          Mulai
          <input
            type="datetime-local"
            value={startsAt}
            onChange={(e) => setStartsAt(e.target.value)}
            required
          />
        </label>
        <label>
          URL poster (opsional)
          <input type="url" value={posterUrl} onChange={(e) => setPosterUrl(e.target.value)} />
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={published}
            onChange={(e) => setPublished(e.target.checked)}
          />
          Langsung tampil ke pembeli
        </label>
        <div className="actions">
          <button type="submit" disabled={busy}>
            {busy ? 'Menyimpan...' : 'Buat event'}
          </button>
        </div>
      </form>
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
