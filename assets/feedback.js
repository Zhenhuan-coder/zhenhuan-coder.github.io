(() => {
  'use strict';

  const section = document.getElementById('feedback');
  if (!section) return;

  const challenge = 500;
  const empty = { likes: 0, dislikes: 0, remaining: challenge };
  const kinds = ['like', 'dislike'];
  const storagePrefix = 'zhenhuan-liu-feedback-v1';
  const buttons = [...section.querySelectorAll('[data-feedback-kind]')];
  const likes = section.querySelector('#feedback-likes');
  const dislikes = section.querySelector('#feedback-dislikes');
  const message = section.querySelector('.feedback-message');
  const effects = section.querySelector('.feedback-effects');
  const note = section.querySelector('.feedback-note');
  const notice = section.querySelector('.feedback-notice');
  const retry = section.querySelector('.feedback-retry');
  const numberFormat = new Intl.NumberFormat('en');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const api = section.dataset.feedbackApi;
  let showThanks = false;

  function readStorage(store, key) {
    try {
      return JSON.parse(window[store].getItem(`${storagePrefix}:${key}`));
    } catch {
      return null;
    }
  }

  function writeStorage(store, key, value) {
    try {
      window[store].setItem(`${storagePrefix}:${key}`, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  }

  function validTotals(value) {
    return value && [value.likes, value.dislikes, value.remaining].every(Number.isSafeInteger)
      && value.likes >= 0 && value.dislikes >= 0
      && value.remaining >= 1 && value.remaining <= challenge;
  }

  function applyVotes(totals, { kind, actionCount }) {
    if (kind === 'like') return { ...totals, likes: totals.likes + actionCount };

    const clicks = challenge - totals.remaining + actionCount;
    return {
      ...totals,
      likes: totals.likes + Math.floor(clicks / challenge) * challenge,
      remaining: challenge - clicks % challenge,
    };
  }

  function display(totals) {
    likes.textContent = numberFormat.format(totals.likes);
    dislikes.textContent = numberFormat.format(totals.dislikes);
    message.toggleAttribute('data-thanks', showThanks && totals.remaining === challenge);
    if (totals.remaining === challenge) {
      message.textContent = showThanks ? 'Looks like you really do like my website. Thank you!' : '';
      return;
    }
    const times = totals.remaining === 1 ? 'time' : 'times';
    message.textContent = `Click ${totals.remaining} more ${times} for your vote to count.`;
  }

  function showNotice(text, canRetry = false) {
    if (notice.textContent !== text) notice.textContent = text;
    note.hidden = !text;
    retry.hidden = !canRetry;
  }

  function animate(amount) {
    if (reducedMotion.matches) return;
    const increment = document.createElement('span');
    increment.className = 'feedback-increment';
    increment.textContent = `+${numberFormat.format(amount)}`;
    effects.replaceChildren(increment);
    increment.addEventListener('animationend', () => increment.remove(), { once: true });
  }

  function launchFireworks() {
    if (reducedMotion.matches) return;

    const overlay = document.createElement('div');
    overlay.className = 'feedback-fireworks';
    overlay.setAttribute('aria-hidden', 'true');
    const centers = [
      [50, 42, 0, '#ffcb45'],
      [23, 32, 180, '#e758be'],
      [76, 33, 360, '#48a3ff'],
      [35, 58, 540, '#22cbb2'],
      [67, 59, 650, '#ff8f55'],
    ];
    const radius = Math.min(170, Math.max(82, window.innerWidth * 0.17));
    const sparksPerBurst = 24;

    for (const [x, y, delay, color] of centers) {
      const burst = document.createElement('div');
      burst.className = 'feedback-burst';
      burst.style.setProperty('--burst-x', `${x}%`);
      burst.style.setProperty('--burst-y', `${y}%`);
      burst.style.setProperty('--delay', `${delay}ms`);
      burst.style.setProperty('--color', color);

      for (let i = 0; i < sparksPerBurst; i += 1) {
        const angle = i * 2 * Math.PI / sparksPerBurst;
        const distance = radius * (i % 2 === 0 ? 1 : 0.65);
        const spark = document.createElement('span');
        spark.className = 'feedback-spark';
        spark.style.setProperty('--spark-x', `${Math.round(Math.cos(angle) * distance)}px`);
        spark.style.setProperty('--spark-y', `${Math.round(Math.sin(angle) * distance)}px`);
        burst.append(spark);
      }
      overlay.append(burst);
    }

    section.querySelector('.feedback-fireworks')?.remove();
    section.append(overlay);
    window.setTimeout(() => overlay.remove(), 2000);
  }

  function celebrate() {
    animate(challenge);
    launchFireworks();
  }

  function renderClick(kind, before, after) {
    const addedLikes = after.likes - before.likes;
    if (kind === 'dislike') showThanks = addedLikes === challenge;
    display(after);
    if (kind === 'dislike' && addedLikes === challenge) {
      celebrate();
    } else if (addedLikes > 0) {
      animate(addedLikes);
    }
    return addedLikes;
  }

  function enableClicks(castVote) {
    for (const button of buttons) {
      button.addEventListener('click', () => castVote(button.dataset.feedbackKind));
      button.disabled = false;
    }
  }

  if (!api) {
    const saved = readStorage('localStorage', 'local-totals');
    let totals = validTotals(saved) ? saved : empty;
    const save = () => {
      const savedInBrowser = writeStorage('localStorage', 'local-totals', totals);
      showNotice(savedInBrowser ? 'Counts are saved in this browser.' : 'Counts are saved for this open page.');
    };
    save();
    display(totals);
    enableClicks(kind => {
      const before = totals;
      totals = applyVotes(totals, { kind, actionCount: 1 });
      renderClick(kind, before, totals);
      save();
    });
    return;
  }

  const isId = id => typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id);
  const savedVisitor = readStorage('localStorage', 'visitor');
  const visitorId = isId(savedVisitor) ? savedVisitor : crypto.randomUUID();
  writeStorage('localStorage', 'visitor', visitorId);
  const endpoint = new URL(api, document.baseURI);
  const outboxKey = `outbox:${endpoint.href}:${visitorId}`;
  const savedOutbox = readStorage('sessionStorage', outboxKey);
  const outbox = Array.isArray(savedOutbox) ? savedOutbox.filter(batch => batch
    && kinds.includes(batch.kind) && isId(batch.requestId) && Number.isInteger(batch.actionCount)
    && batch.actionCount >= 1 && batch.actionCount <= challenge
  ).map(batch => ({ ...batch, sealed: true })) : [];

  let totals = empty;
  let ready = false;
  let syncing = false;
  let retryNeeded = false;
  let scheduled = 0;

  const projected = () => outbox.reduce(applyVotes, totals);
  const saveOutbox = () => writeStorage('sessionStorage', outboxKey, outbox);

  async function readJson(url, options) {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 5000);
    try {
      const response = await fetch(url, { cache: 'no-store', signal: controller.signal, ...options });
      if (!response.ok) throw new Error('Feedback request failed.');
      return await response.json();
    } finally {
      window.clearTimeout(timeout);
    }
  }

  async function request(url, options) {
    const data = await readJson(url, options);
    if (!validTotals(data)) throw new Error('Invalid feedback totals.');
    return data;
  }

  async function readPublishedCount() {
    if (endpoint.origin === window.location.origin) return null;
    try {
      const published = await readJson(new URL('feedback-count.json', document.baseURI));
      const fallback = { likes: published.likes, dislikes: published.dislikes, remaining: challenge };
      if (!validTotals(fallback)) return null;
      if (!ready) display(fallback);
      return fallback;
    } catch {
      return null;
    }
  }

  const publishedCount = readPublishedCount();

  async function sendOutbox() {
    while (outbox.length) {
      const batch = outbox[0];
      batch.sealed = true;
      saveOutbox();
      const { kind, requestId, actionCount } = batch;
      totals = await request(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visitorId, kind, requestId, actionCount }),
        keepalive: true,
      });
      outbox.shift();
      saveOutbox();
      if (!ready) continue;

      // Another tab can advance the same visitor's challenge between requests.
      if (kind === 'dislike' && totals.addedLikes === challenge && !batch.awarded) {
        showThanks = !outbox.some(next => next.kind === 'dislike');
        celebrate();
      }
      display(projected());
    }
  }

  async function sync() {
    if (syncing) return;
    syncing = true;
    retryNeeded = false;
    retry.hidden = true;
    try {
      if (!ready) {
        showNotice('Loading vote totals…');
        const url = new URL(endpoint);
        url.searchParams.set('visitorId', visitorId);
        totals = await request(url);
      }
      await sendOutbox();
      if (!ready) enableClicks(castVote);
      ready = true;
      display(totals);
      showNotice('');
    } catch {
      retryNeeded = true;
      if (ready) {
        showNotice('Could not sync your votes yet.', true);
      } else if (await publishedCount) {
        showNotice('Showing the last synced total. Live voting is unavailable on this connection.', true);
      } else {
        showNotice('Could not load vote totals.', true);
      }
    } finally {
      syncing = false;
    }
  }

  function castVote(kind) {
    const before = projected();
    let batch = outbox.at(-1);
    if (batch?.kind !== kind || batch.sealed || batch.actionCount === challenge) {
      batch = { kind, requestId: crypto.randomUUID(), actionCount: 0 };
      outbox.push(batch);
    }
    batch.actionCount += 1;
    const addedLikes = renderClick(kind, before, projected());
    if (kind === 'dislike' && addedLikes > 0) batch.awarded = true;
    saveOutbox();
    if (!scheduled && !syncing && !retryNeeded) {
      scheduled = window.setTimeout(() => {
        scheduled = 0;
        void sync();
      }, 240);
    }
  }

  retry.addEventListener('click', sync);
  window.addEventListener('pagehide', () => {
    if (ready && outbox.length) void sync();
  });
  void sync();
})();
