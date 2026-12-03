(() => {
  'use strict';

  const button = document.getElementById('copy-email');
  const address = document.getElementById('email-address');
  const status = document.getElementById('email-copy-status');
  let resetLabel;

  function copyUsingSelection(text) {
    const field = document.createElement('textarea');
    field.value = text;
    field.readOnly = true;
    field.style.position = 'fixed';
    field.style.left = '-9999px';
    document.body.appendChild(field);
    try {
      field.select();
      return document.execCommand('copy');
    } catch {
      return false;
    } finally {
      field.remove();
      button.focus({ preventScroll: true });
    }
  }

  button.addEventListener('click', async () => {
    const text = address.textContent.trim();
    let copied = false;
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      copied = copyUsingSelection(text);
    }

    if (!copied) {
      address.hidden = false;
      const selection = window.getSelection();
      if (selection) {
        const range = document.createRange();
        range.selectNodeContents(address);
        selection.removeAllRanges();
        selection.addRange(range);
      }
      status.textContent = 'Email address shown for manual copying.';
      return;
    }

    address.hidden = true;
    button.textContent = 'Copied';
    status.textContent = 'Email address copied.';
    window.clearTimeout(resetLabel);
    resetLabel = window.setTimeout(() => { button.textContent = 'Email'; }, 1800);
  });

  button.hidden = false;
  address.hidden = true;
})();
