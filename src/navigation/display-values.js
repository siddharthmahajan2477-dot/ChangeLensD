const isoTime = /\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})(?!\d)/g;
const date = new Intl.DateTimeFormat('en-GB', { day:'2-digit', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit', hourCycle:'h23' });

export function readableTimes(text, showOriginal = false) {
  return String(text).replace(isoTime, value => {
    const time = new Date(value);
    if (!Number.isFinite(time.getTime())) return value;
    const formatted = date.format(time).replace(' at ', ', ');
    return showOriginal ? formatted + ' (ISO ' + value + ')' : formatted;
  });
}

export function setDisplayText(element, text) {
  const original = String(text);
  element.textContent = readableTimes(original);
  const timestamps = original.match(isoTime);
  if (timestamps) element.title = timestamps.join(' · ');
}

export function checkTitle(name) {
  return String(name ?? '').replace(/^(?:(?:CONTROLLED TEST CASE|TEST)\s*[-–—:]\s*)+/i, '');
}
