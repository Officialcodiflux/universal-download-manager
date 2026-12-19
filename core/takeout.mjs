// Generic HTTP jobs cannot follow Takeout redirects. Only explicit archive
// selection may start the dedicated desktop or extension transport.
export const takeoutPage = 'https://takeout.google.com/manage';
export const takeoutMessage = 'Get a fresh Google Takeout link. In the extension, open Google Takeout queue and select Start in UDM.';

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

// Older releases erased temporary addresses before recording the provider.
// Only infer it for the canonical export name when no source remains.
export function redactedTakeout(item) {
  return !item.url && item.needsAddress && !item.browserOnly && item.status !== 'complete' &&
    /^takeout-\d{8}T\d{6}Z-\d+-\d{3,}\.(zip|tgz|tar\.gz)$/i.test(item.filename);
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
  if (item.status !== 'complete') {
    item.browserOnly = 'takeout';
    if (item.status !== 'cancelled') item.status = 'error';
    item.error = takeoutMessage;
  }
  return item;
}
