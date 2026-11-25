/** Two-step confirmation tied to the exact record displayed in the UI. */
export function inlineConfirmation(button) {
  const label = button.textContent;
  let pending;
  function reset() {
    pending = undefined;
    button.textContent = label;
  }
  function confirm(record, announce) {
    if (pending === record) {
      reset();
      return true;
    }
    pending = record;
    button.textContent = 'Confirm ' + label.charAt(0).toLowerCase() + label.slice(1);
    announce();
    return false;
  }
  button.addEventListener('keydown', event => { if (event.key === 'Escape') reset(); });
  return { confirm, reset };
}
