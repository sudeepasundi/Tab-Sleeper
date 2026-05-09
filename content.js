const ACTIVITY_THROTTLE_MS = 5000;
let lastActivityReport = 0;

async function reportActivity() {
  const now = Date.now();
  if (now - lastActivityReport < ACTIVITY_THROTTLE_MS) {
    return;
  }

  lastActivityReport = now;

  try {
    await chrome.runtime.sendMessage({ type: 'USER_ACTIVITY' });
  } catch (error) {
    // The extension context can be invalidated while a tab is navigating.
  }
}

['mousedown', 'keydown', 'scroll', 'touchstart', 'visibilitychange'].forEach((eventName) => {
  window.addEventListener(eventName, reportActivity, { passive: true });
});

reportActivity();
