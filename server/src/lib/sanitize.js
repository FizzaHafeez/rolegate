/**
 * Defence in depth for user-generated text that other users will see.
 *
 * The primary protection against XSS is contextual escaping: the SPA renders
 * every value as a text node (React escapes by default and the codebase contains
 * no dangerouslySetInnerHTML), the API only ever replies with
 * application/json, and the CSP forbids inline script. This function is the
 * second layer — a display name has no legitimate use for markup, so tags are
 * stripped before the value is ever stored.
 */
const TAG = /<\/?[a-z][\s\S]*?>/gi;
const CONTROL = /[\u0000-\u001F\u007F]/g;

export function stripTags(value) {
  if (typeof value !== 'string') return value;
  return value
    .replace(TAG, '')
    .replace(/[<>]/g, '')
    .replace(CONTROL, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}
