export const basePath = document.documentElement.dataset.basePath ?? '';
export const onPages = document.documentElement.dataset.hosting === 'pages';
export const siteRelease = document.documentElement.dataset.release ?? '';

/** @param {string} route */
export function siteUrl(route) {
  return basePath + (onPages && !route.endsWith('/') ? `${route}/` : route);
}

/** @param {string} pathname */
export function siteRoute(pathname) {
  const route = basePath && pathname.startsWith(`${basePath}/`) ? pathname.slice(basePath.length) : pathname;
  return route.replace(/\/$/, '') || '/';
}
