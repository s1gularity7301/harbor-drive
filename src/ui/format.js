export const lapClock = (seconds, digits) => {
  if (!(seconds > 0)) return digits === 1 ? '0:00.0' : '–:––.–––';
  const scale = 10 ** digits;
  const total = Math.floor(seconds * scale);
  const minutes = Math.floor(total / (60 * scale));
  const rest = ((total - minutes * 60 * scale) / scale).toFixed(digits);
  return `${minutes}:${rest.padStart(digits + 3, '0')}`;
};

export const gap = (seconds, digits = 2) => `${seconds < 0 ? '−' : '+'}${Math.abs(seconds).toFixed(digits)}`;
