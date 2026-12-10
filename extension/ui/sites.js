/** The site access a recording needs. Chrome refuses a pattern that covers both schemes (*://), so the page's own is used. */
export function relatedSite(url) {
  const h = url.hostname;
  return !/^[\d.]+$/.test(h) && h.split('.').length >= 3 ? h.split('.').slice(1).join('.') : null;
}
export function siteAccess(url, withRelated) {
  const related = withRelated && relatedSite(url);
  return [url.protocol + '//' + url.hostname + '/*', ...(related ? [url.protocol + '//*.' + related + '/*'] : [])];
}
