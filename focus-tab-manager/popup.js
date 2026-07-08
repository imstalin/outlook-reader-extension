// Focus Tab Manager - popup script

const els = {
  statusBadge: document.getElementById('statusBadge'),
  focusTitle: document.getElementById('focusTitle'),
  startBtn: document.getElementById('startBtn'),
  stopBtn: document.getElementById('stopBtn'),
  idleTimeout: document.getElementById('idleTimeout'),
  saveTimeoutBtn: document.getElementById('saveTimeoutBtn'),
  whitelist: document.getElementById('whitelist'),
  saveWhitelistBtn: document.getElementById('saveWhitelistBtn'),
  cleanupNowBtn: document.getElementById('cleanupNowBtn'),
  parkedList: document.getElementById('parkedList'),
  clearParkedBtn: document.getElementById('clearParkedBtn'),
  toast: document.getElementById('toast')
};

function sendMessage(message) {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(message, (response) => {
        if (chrome.runtime.lastError) {
          resolve({ ok: false, error: chrome.runtime.lastError.message });
          return;
        }
        resolve(response || { ok: false, error: 'No response' });
      });
    } catch (err) {
      resolve({ ok: false, error: String(err && err.message ? err.message : err) });
    }
  });
}

let toastTimer = null;
function showToast(message) {
  els.toast.textContent = message;
  els.toast.hidden = false;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.hidden = true;
  }, 1800);
}

function formatRelativeTime(ms) {
  const diff = Date.now() - ms;
  if (diff < 60_000) return 'just now';
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

function renderParkedTabs(parkedTabs) {
  els.parkedList.innerHTML = '';
  if (!parkedTabs || parkedTabs.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'parked__empty';
    empty.textContent = 'No parked tabs yet.';
    els.parkedList.appendChild(empty);
    return;
  }

  parkedTabs.forEach((entry, index) => {
    const li = document.createElement('li');
    li.className = 'parked__item';

    const meta = document.createElement('div');
    meta.className = 'parked__meta';

    const title = document.createElement('div');
    title.className = 'parked__title';
    title.textContent = entry.title || entry.url || 'Untitled';
    title.title = entry.title || '';

    const url = document.createElement('div');
    url.className = 'parked__url';
    url.textContent = entry.url || '';
    url.title = entry.url || '';

    const time = document.createElement('div');
    time.className = 'parked__time';
    time.textContent = `Parked ${formatRelativeTime(entry.closedAt)}`;

    meta.append(title, url, time);

    const restoreBtn = document.createElement('button');
    restoreBtn.className = 'btn btn-small btn-secondary';
    restoreBtn.textContent = 'Restore';
    restoreBtn.addEventListener('click', async () => {
      restoreBtn.disabled = true;
      const res = await sendMessage({ type: 'restoreParkedTab', index });
      if (res.ok) {
        showToast('Tab restored');
        await refresh();
      } else {
        restoreBtn.disabled = false;
        showToast(res.error || 'Restore failed');
      }
    });

    li.append(meta, restoreBtn);
    els.parkedList.appendChild(li);
  });
}

function renderState(payload) {
  const { state, focusTab } = payload || {};
  if (!state) return;

  const focusMode = Boolean(state.focusMode);
  els.statusBadge.textContent = focusMode ? 'On' : 'Off';
  els.statusBadge.classList.toggle('badge-on', focusMode);
  els.statusBadge.classList.toggle('badge-off', !focusMode);

  els.startBtn.disabled = focusMode;
  els.stopBtn.disabled = !focusMode;

  if (focusMode && focusTab && focusTab.title) {
    els.focusTitle.textContent = focusTab.title;
    els.focusTitle.title = focusTab.url || '';
  } else if (focusMode) {
    els.focusTitle.textContent = 'Focus mode on (active tab not detected)';
    els.focusTitle.title = '';
  } else {
    els.focusTitle.textContent = 'No focus tab';
    els.focusTitle.title = '';
  }

  if (document.activeElement !== els.idleTimeout) {
    els.idleTimeout.value = Number(state.idleTimeoutMinutes) || 30;
  }
  if (document.activeElement !== els.whitelist) {
    els.whitelist.value = Array.isArray(state.whitelistDomains)
      ? state.whitelistDomains.join('\n')
      : '';
  }

  renderParkedTabs(state.parkedTabs || []);
}

async function refresh() {
  const res = await sendMessage({ type: 'getState' });
  if (res.ok) renderState(res);
}

els.startBtn.addEventListener('click', async () => {
  els.startBtn.disabled = true;
  const res = await sendMessage({ type: 'startFocus' });
  if (res.ok) {
    showToast('Focus mode started');
  } else {
    showToast(res.error || 'Failed to start focus mode');
  }
  await refresh();
});

els.stopBtn.addEventListener('click', async () => {
  els.stopBtn.disabled = true;
  const res = await sendMessage({ type: 'stopFocus' });
  if (res.ok) {
    showToast('Focus mode stopped');
  } else {
    showToast(res.error || 'Failed to stop focus mode');
  }
  await refresh();
});

els.saveTimeoutBtn.addEventListener('click', async () => {
  const minutes = Math.max(1, Math.floor(Number(els.idleTimeout.value) || 0));
  const res = await sendMessage({ type: 'setIdleTimeout', minutes });
  if (res.ok) {
    showToast(`Idle timeout set to ${res.minutes} min`);
  } else {
    showToast(res.error || 'Failed to save timeout');
  }
});

els.saveWhitelistBtn.addEventListener('click', async () => {
  const domains = els.whitelist.value
    .split(/\r?\n/)
    .map((d) => d.trim())
    .filter(Boolean);
  const res = await sendMessage({ type: 'setWhitelist', domains });
  if (res.ok) {
    showToast(`Whitelist saved (${res.domains.length})`);
  } else {
    showToast(res.error || 'Failed to save whitelist');
  }
});

els.cleanupNowBtn.addEventListener('click', async () => {
  const res = await sendMessage({ type: 'runCleanupNow' });
  if (res.ok) {
    showToast('Cleanup run');
    await refresh();
  } else {
    showToast(res.error || 'Cleanup failed');
  }
});

els.clearParkedBtn.addEventListener('click', async () => {
  const res = await sendMessage({ type: 'clearParkedTabs' });
  if (res.ok) {
    showToast('Parked tabs cleared');
    await refresh();
  } else {
    showToast(res.error || 'Failed to clear');
  }
});

// React to state changes initiated outside the popup
chrome.storage.onChanged.addListener((_changes, area) => {
  if (area === 'local') refresh();
});

document.addEventListener('DOMContentLoaded', refresh);
