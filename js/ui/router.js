// 해시 라우터 (구현 계획 2.4절). '#/explore?k=港&view=rules' → { name: 'explore', params: [], query: { k: '港', view: 'rules' } }

export const ROUTES = ['today', 'session', 'placement', 'explore', 'rules', 'map', 'false', 'log', 'settings', 'dev'];
export const DEFAULT_ROUTE = 'today';

export function parseHash(hash) {
  const raw = (hash ?? '').replace(/^#\/?/, '');
  const q = raw.indexOf('?');
  const path = q === -1 ? raw : raw.slice(0, q);
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  const query = Object.fromEntries(new URLSearchParams(q === -1 ? '' : raw.slice(q + 1)));
  return { name: parts[0] ?? DEFAULT_ROUTE, params: parts.slice(1), query };
}

export function buildHash(name, params = [], query = {}) {
  const path = [name, ...params].map(encodeURIComponent).join('/');
  const qs = new URLSearchParams(Object.entries(query).filter(([, v]) => v != null && v !== '')).toString();
  return `#/${path}${qs ? `?${qs}` : ''}`;
}

/** 해시가 바뀔 때마다 onRoute(route). 모르는 화면은 기본 화면으로 */
export function startRouter(onRoute) {
  const go = () => {
    const route = parseHash(location.hash);
    if (!ROUTES.includes(route.name)) {
      location.replace(buildHash(DEFAULT_ROUTE));
      return;
    }
    onRoute(route);
  };
  window.addEventListener('hashchange', go);
  go();
}
