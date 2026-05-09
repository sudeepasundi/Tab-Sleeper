const ALARM_PREFIX = 'sleep-tab-';
const TAB_STATE_PREFIX = 'tab-';
const BLOCKED_URL_PREFIXES = ['chrome://', 'chrome-extension://', 'about:', 'data:'];

const DEFAULT_PREFS = {
  autoSleep: true,
  timeoutMinutes: 30,
  whitelist: [],
  blacklist: [],
  skipAudible: true,
  skipPinned: true,
};

// TESTING CHECKLIST:
// 1. Load unpacked at chrome://extensions with Developer Mode ON
// 2. Open 5+ tabs, wait past timeout -> tabs should discard
// 3. Click a discarded tab -> reloads correctly
// 4. Popup shows correct sleep/wake state per tab
// 5. "Sleep all" skips audible and pinned tabs
// 6. Whitelist pattern prevents auto-sleep for matching URLs
// 7. Alt+S sleeps active tab (focus moves to next tab first)
// 8. Alt+W wakes active tab
// 9. Options page saves and persists across browser restart
// 10. Closing a tab removes its storage entry (no leaks)

function tabStateKey(tabId) {
  return `${TAB_STATE_PREFIX}${tabId}`;
}

async function getPrefs() {
  const stored = await chrome.storage.sync.get(DEFAULT_PREFS).catch(() => ({}));
  return {
    ...DEFAULT_PREFS,
    ...stored,
    whitelist: Array.isArray(stored.whitelist) ? stored.whitelist : DEFAULT_PREFS.whitelist,
    blacklist: Array.isArray(stored.blacklist) ? stored.blacklist : DEFAULT_PREFS.blacklist,
  };
}

async function getTabState(tabId) {
  const key = tabStateKey(tabId);
  const stored = await chrome.storage.local.get(key).catch(() => ({}));
  return {
    sleeping: false,
    lastActive: 0,
    title: '',
    url: '',
    ...(stored[key] || {}),
  };
}

async function setTabState(tabId, patch) {
  const current = await getTabState(tabId);
  const next = { ...current, ...patch };
  await chrome.storage.local.set({ [tabStateKey(tabId)]: next });
  return next;
}

function escapeRegExp(value) {
  return value.replace(/[|\\{}()[\]^$+?.]/g, '\\$&');
}

// Convert glob patterns like "*://mail.google.com/*" to RegExp and test against a URL.
function matchesPattern(url, patterns) {
  if (!url || !Array.isArray(patterns)) {
    return false;
  }

  return patterns
    .map((pattern) => String(pattern || '').trim())
    .filter(Boolean)
    .some((pattern) => {
      const regexSource = `^${escapeRegExp(pattern).replace(/\\\*/g, '.*')}$`;
      try {
        return new RegExp(regexSource).test(url);
      } catch (error) {
        console.warn('Ignoring invalid URL glob pattern:', pattern, error);
        return false;
      }
    });
}

function isBlockedUrl(url) {
  return !url || BLOCKED_URL_PREFIXES.some((prefix) => url.startsWith(prefix));
}

async function isSleepable(tab) {
  if (!tab || isBlockedUrl(tab.url)) {
    return false;
  }

  const prefs = await getPrefs();
  const forceSleep = matchesPattern(tab.url, prefs.blacklist);

  if (forceSleep) {
    return true;
  }

  if (tab.pinned && prefs.skipPinned) {
    return false;
  }

  if (tab.audible && prefs.skipAudible) {
    return false;
  }

  if (matchesPattern(tab.url, prefs.whitelist)) {
    return false;
  }

  return true;
}

async function sleepTab(tabId) {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!tab || tab.active) {
    return;
  }

  const sleepable = await isSleepable(tab);
  if (!sleepable) {
    return;
  }

  try {
    const discardedTab = await chrome.tabs.discard(tabId);
    const refreshedTab = discardedTab || await chrome.tabs.get(tabId).catch(() => null);

    await setTabState(tabId, {
      sleeping: Boolean(refreshedTab && refreshedTab.discarded),
      lastActive: Date.now(),
      title: tab.title || '',
      url: tab.url || '',
    });
  } catch (error) {
    console.error('Failed to discard tab:', tabId, error);
    await setTabState(tabId, { sleeping: false });
  }

  await updateBadge();
}

async function wakeTab(tabId) {
  await setTabState(tabId, { sleeping: false, lastActive: Date.now() });

  try {
    await chrome.tabs.reload(tabId);
  } catch (error) {
    console.warn('Failed to reload tab:', tabId, error);
  }

  await updateBadge();
}

async function sleepAllInWindow(windowId) {
  const tabs = await chrome.tabs.query({ windowId }).catch(() => []);
  await Promise.all(tabs.filter((tab) => !tab.active).map((tab) => sleepTab(tab.id)));
}

async function sleepTabFromUserAction(tabId) {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!tab) {
    return;
  }

  if (tab.active) {
    const focusMoved = await focusAnotherTabBeforeSleeping(tab);
    if (!focusMoved) {
      return;
    }
  }

  await sleepTab(tabId);
}

async function updateBadge() {
  try {
    const tabs = await chrome.tabs.query({});
    const activeTabIds = new Set(tabs.map((tab) => tab.id));
    const entries = await chrome.storage.local.get(null);

    const staleKeys = Object.keys(entries).filter((key) => {
      if (!key.startsWith(TAB_STATE_PREFIX)) {
        return false;
      }

      const tabId = Number(key.slice(TAB_STATE_PREFIX.length));
      return !activeTabIds.has(tabId);
    });

    if (staleKeys.length) {
      await chrome.storage.local.remove(staleKeys);
    }

    let sleepingCount = 0;
    await Promise.all(tabs.map(async (tab) => {
      const state = await getTabState(tab.id);
      const sleeping = Boolean(tab.discarded);

      if (state.sleeping !== sleeping) {
        await setTabState(tab.id, { sleeping });
      }

      if (sleeping) {
        sleepingCount += 1;
      }
    }));

    await chrome.action.setBadgeBackgroundColor({ color: '#6366f1' });
    await chrome.action.setBadgeText({ text: sleepingCount > 0 ? String(sleepingCount) : '' });
  } catch (error) {
    // Badge state is helpful but non-critical, so failures are intentionally ignored.
  }
}

async function scheduleAutoSleep(tabId) {
  const prefs = await getPrefs();
  cancelAutoSleep(tabId);

  if (!prefs.autoSleep) {
    return;
  }

  // Service workers can stop between events; chrome.alarms persists the timer.
  await chrome.alarms.create(`${ALARM_PREFIX}${tabId}`, {
    delayInMinutes: Math.max(1, Number(prefs.timeoutMinutes) || DEFAULT_PREFS.timeoutMinutes),
  });
}

function cancelAutoSleep(tabId) {
  chrome.alarms.clear(`${ALARM_PREFIX}${tabId}`);
}

async function getTabsWithState() {
  const tabs = await chrome.tabs.query({}).catch(() => []);
  const enriched = await Promise.all(tabs.map(async (tab) => {
    const state = await getTabState(tab.id);
    const sleeping = Boolean(tab.discarded);
    const nextState = state.sleeping === sleeping ? state : await setTabState(tab.id, { sleeping });

    return {
      id: tab.id,
      windowId: tab.windowId,
      title: tab.title || state.title || 'Untitled tab',
      url: tab.url || state.url || '',
      favIconUrl: tab.favIconUrl || '',
      active: Boolean(tab.active),
      pinned: Boolean(tab.pinned),
      audible: Boolean(tab.audible),
      discarded: Boolean(tab.discarded),
      lastAccessed: tab.lastAccessed || state.lastActive || 0,
      sleeping,
      state: nextState,
    };
  }));

  await updateBadge();

  return enriched.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
}

async function focusAnotherTabBeforeSleeping(tab) {
  const tabs = await chrome.tabs.query({ windowId: tab.windowId }).catch(() => []);
  const candidates = tabs
    .filter((candidate) => candidate.id !== tab.id)
    .sort((a, b) => {
      if (a.index !== b.index) {
        return Math.abs(a.index - tab.index) - Math.abs(b.index - tab.index);
      }
      return a.index - b.index;
    });

  const nextTab = candidates[0];
  if (!nextTab) {
    return false;
  }

  await chrome.tabs.update(nextTab.id, { active: true }).catch(() => null);
  return true;
}

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (!alarm.name.startsWith(ALARM_PREFIX)) {
    return;
  }

  const tabId = Number(alarm.name.slice(ALARM_PREFIX.length));
  if (Number.isInteger(tabId)) {
    await sleepTab(tabId);
  }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    switch (msg && msg.type) {
      case 'SLEEP_TAB':
        await sleepTabFromUserAction(msg.tabId);
        sendResponse({ ok: true });
        break;

      case 'WAKE_TAB':
        await wakeTab(msg.tabId);
        sendResponse({ ok: true });
        break;

      case 'SLEEP_ALL_WINDOW':
        await sleepAllInWindow(msg.windowId);
        sendResponse({ ok: true });
        break;

      case 'GET_TAB_STATES':
        sendResponse({ tabs: await getTabsWithState() });
        break;

      case 'USER_ACTIVITY':
        if (sender.tab && sender.tab.id !== undefined) {
          await setTabState(sender.tab.id, { sleeping: false, lastActive: Date.now() });
          await scheduleAutoSleep(sender.tab.id);
          await updateBadge();
        }
        sendResponse({ ok: true });
        break;

      case 'SAVE_PREFS':
        await chrome.storage.sync.set(msg.prefs || {});
        await scheduleAllTabs();
        sendResponse({ ok: true });
        break;

      case 'GET_PREFS':
        sendResponse({ prefs: await getPrefs() });
        break;

      default:
        sendResponse({ ok: false, error: 'Unknown message type' });
    }
  })().catch((error) => {
    console.error('Message handler failed:', error);
    sendResponse({ ok: false, error: error.message });
  });

  // Async responses need the message channel kept open in MV3.
  return true;
});

chrome.commands.onCommand.addListener(async (command) => {
  const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true }).catch(() => []);
  if (!activeTab || activeTab.id === undefined) {
    return;
  }

  if (command === 'sleep-active-tab') {
    await sleepTabFromUserAction(activeTab.id);
  }

  if (command === 'wake-active-tab') {
    await wakeTab(activeTab.id);
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  chrome.storage.local.remove(tabStateKey(tabId));
  cancelAutoSleep(tabId);
  updateBadge();
});

chrome.runtime.onStartup.addListener(async () => {
  await scheduleAllTabs();
  await updateBadge();
});

chrome.runtime.onInstalled.addListener(async () => {
  await scheduleAllTabs();
  await updateBadge();
});

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  await setTabState(tabId, { sleeping: false, lastActive: Date.now() });
  await scheduleAutoSleep(tabId);
  await updateBadge();
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.discarded !== undefined) {
    await setTabState(tabId, {
      sleeping: Boolean(changeInfo.discarded),
      lastActive: Date.now(),
      title: tab.title || '',
      url: tab.url || '',
    });
    await updateBadge();
    return;
  }

  if (changeInfo.status === 'complete' || changeInfo.url) {
    await setTabState(tabId, {
      sleeping: false,
      lastActive: Date.now(),
      title: tab.title || '',
      url: tab.url || '',
    });
    await scheduleAutoSleep(tabId);
    await updateBadge();
  }
});

async function scheduleAllTabs() {
  const tabs = await chrome.tabs.query({}).catch(() => []);
  await Promise.all(tabs.map((tab) => scheduleAutoSleep(tab.id)));
}
