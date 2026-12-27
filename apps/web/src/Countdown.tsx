import { useEffect, useRef, useState } from 'react';
import { useLanguage } from './i18n';

type Props = {
  target: string;
  serverTime: string;
  prefix: string;
  expiredText: string;
  big?: boolean;
};

function formatRemaining(ms: number, dayLabel: string) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  const time = `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  return days > 0 ? `${days} ${dayLabel} ${time}` : time;
}

export function Countdown({ target, serverTime, prefix, expiredText, big = false }: Props) {
  const { t } = useLanguage();
  const [now, setNow] = useState(() => Date.now());
  const anchor = useRef({ server: Date.parse(serverTime), client: Date.now() });

  useEffect(() => {
    const server = Date.parse(serverTime);
    if (server !== anchor.current.server) {
      anchor.current = { server, client: Date.now() };
    }
  }, [serverTime]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const serverNow = anchor.current.server + (now - anchor.current.client);
  const remaining = Date.parse(target) - serverNow;
  if (remaining <= 0) {
    return <span className={big ? 'countdown-big countdown-done' : undefined}>{expiredText}</span>;
  }
  if (big) {
    const total = Math.floor(remaining / 1000);
    const days = Math.floor(total / 86400);
    const hours = Math.floor((total % 86400) / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = total % 60;
    const pad = (n: number) => String(n).padStart(2, '0');
    let value: number;
    let unit: string;
    let clock: string;
    if (days > 0) {
      value = days;
      unit = t.countdownDay;
      clock = `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
    } else if (hours > 0) {
      value = hours;
      unit = t.countdownHour;
      clock = `${pad(minutes)}:${pad(seconds)}`;
    } else if (minutes > 0) {
      value = minutes;
      unit = t.countdownMinute;
      clock = pad(seconds);
    } else {
      value = seconds;
      unit = t.countdownSecond;
      clock = '';
    }
    return (
      <span className="countdown-big">
        <span className="countdown-big-row">
          <span className="countdown-big-value">{value}</span>
          <span className="countdown-big-unit">{unit}</span>
        </span>
        {clock && <span className="countdown-big-clock">{clock}</span>}
      </span>
    );
  }
  return (
    <span>
      {prefix} {formatRemaining(remaining, t.countdownDay)}
    </span>
  );
}
