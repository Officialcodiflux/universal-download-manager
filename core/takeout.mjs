// Keep the download in the signed-in browser. No account data or credentials
// cross from the browser into the download engine.
export const takeoutPage = 'https://takeout.google.com/manage';
export const takeoutMessage = 'Open Google Takeout in the browser signed in to your export account. Choose the ZIP part there.';

export function isTakeout(value) {
  if (!value) return false;
  try {
    const host = new URL(value).hostname.replace(/\.+$/, '');
    return /(^|\.)(?:takeout\.google\.com|takeout-download\.usercontent\.google\.com|takeout\.googleusercontent\.com)$/.test(host);
  } catch { return false; }
}

// Only an explicitly pasted, single HTTPS archive may be sent to the default
// browser. For old jobs and all other paths use Google's fixed exports page.
export function takeoutDestination(value) {
  if (!isTakeout(value)) return takeoutPage;
  const url = new URL(value);
  if (url.origin !== 'https://takeout-download.usercontent.google.com' ||
      url.username || url.password || url.hash || url.href.length > 2048 ||
      !/^\/download\/[a-z0-9._-]+\.(zip|tgz|tar\.gz)$/i.test(url.pathname)) return takeoutPage;
  return url.href;
}

export function markTakeout(item) {
  item.url = '';
  delete item.audioUrl;
  delete item.headers;
  item.needsAddress = true;
  item.needsReview = false;
  item.networkRetry = 0;
  item.scheduledAt = null;
  item.notice = null;
  item.error = null;
  if (!['complete','cancelled'].includes(item.status)) {
    item.browserOnly = 'takeout';
    item.status = 'error';
    item.error = takeoutMessage;
  }
  return item;
}
