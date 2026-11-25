export function validateTemplate(input) {
  if (!Array.isArray(input?.checks) || input.checks.length > 20) throw new Error('Use at most 20 checklist names.');
  const checks = input.checks.map((entry) => {
    if (typeof entry !== 'string' || !entry.trim() || entry.trim().length > 200) throw new Error('Every checklist name must be 1–200 characters.');
    return entry.trim();
  });
  if (new Set(checks.map((entry) => entry.toLocaleLowerCase())).size !== checks.length) throw new Error('Checklist names must be unique.');
  return { version: 1, checks };
}
