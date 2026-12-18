import { isTakeout } from './takeout.mjs';
// Temporary links stay in process memory. Do not silently replay a stripped URL.
export function temporary(value) {
  if (!value) return false;
  if (isTakeout(value)) return true;
  const url = new URL(value);
  return /(^|\.)(?:googlevideo\.com|(?:takeout|drive|accounts|drive\.usercontent)\.google\.com|googleusercontent\.com)$/i.test(url.hostname.replace(/\.$/,'')) ||
    [...url.searchParams.keys()].some(key=>/^(?:token|access_token|id_token|auth|authkey|confirm|signature|sig|lsig|expires|policy|key-pair-id|resourcekey|x-amz-.+|x-goog-.+)$/i.test(key));
}

export function forHistory(download) {
  const {headers,sabr,handoff,...saved} = download;
  if (sabr || temporary(saved.url) || temporary(saved.audioUrl)) {
    if (saved.audioUrl) saved.separateAudio=true;
    saved.url = '';
    delete saved.audioUrl;
    saved.needsAddress = true;
    if (!['complete','cancelled'].includes(saved.status)) {
      saved.status = 'paused';
      saved.needsReview = false;
      saved.notice = 'Temporary link expired. Refresh the download address.';
    }
  }
  if (['hls','dash'].includes(saved.kind)) saved.segments = saved.segments.map(({url,...segment})=>segment);
  for (const key of ['error','notice','cleanupError']) {
    if (saved[key]) saved[key] = saved[key].replace(/https?:\/\/\S+/gi,'[link]');
  }
  return saved;
}

const offline = new Set(['ENETDOWN','ENETUNREACH','EHOSTUNREACH','EAI_AGAIN','ENOTFOUND','ETIMEDOUT']);
export function networkBackoff(error, attempts) {
  if (!offline.has(error?.code) || attempts >= 6) return 0;
  return Math.min(60000, 2000 * 2 ** attempts);
}
