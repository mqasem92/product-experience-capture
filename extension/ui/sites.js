/** The site access a recording needs. Chrome refuses a pattern that covers both schemes (*://), so the page's own is used. */
export function relatedSite(url) {
  const h = url.hostname;
  return !/^[\d.]+$/.test(h) && h.split('.').length >= 3 ? h.split('.').slice(1).join('.') : null;
}
export function siteAccess(url, withRelated) {
  const related = withRelated && relatedSite(url);
  return [url.protocol + '//' + url.hostname + '/*', ...(related ? [url.protocol + '//*.' + related + '/*'] : [])];
}
/** Is an address covered by one of the site patterns above? (patterns name whole sites) */
export function inScope(patterns, address) {
  let u; try { u = new URL(address); } catch { return false; }
  if (!/^https?:$/.test(u.protocol)) return false;
  return patterns.some(p => {
    if (p === '<all_urls>') return true;
    const [, scheme, host] = p.match(/^(\*|https?):\/\/([^/]+)\//) || [];
    return host && (scheme === '*' || scheme + ':' === u.protocol) && (host === '*' || host === u.hostname || host.startsWith('*.') && (u.hostname === host.slice(2) || u.hostname.endsWith(host.slice(1))));
  });
}
