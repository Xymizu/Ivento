import { AdminApp } from './AdminApp';
import { PublicApp } from './Public';

export function App() {
  const path = window.location.pathname;
  if (path === '/admin' || path.startsWith('/admin/')) return <AdminApp />;
  return <PublicApp path={path} />;
}
