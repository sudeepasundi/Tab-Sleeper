const form = document.getElementById('optionsForm');
const autoSleep = document.getElementById('autoSleep');
const timeoutMinutes = document.getElementById('timeoutMinutes');
const timeoutNumber = document.getElementById('timeoutNumber');
const timeoutValue = document.getElementById('timeoutValue');
const skipAudible = document.getElementById('skipAudible');
const skipPinned = document.getElementById('skipPinned');
const whitelist = document.getElementById('whitelist');
const blacklist = document.getElementById('blacklist');
const saveButton = document.getElementById('saveButton');
const saveStatus = document.getElementById('saveStatus');

function sendMessage(message) {
  return chrome.runtime.sendMessage(message);
}

function clampTimeout(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) {
    return 30;
  }

  return Math.min(120, Math.max(1, Math.round(number)));
}

function parsePatterns(value) {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function renderPatterns(patterns) {
  return Array.isArray(patterns) ? patterns.join('\n') : '';
}

function syncTimeout(value) {
  const next = clampTimeout(value);
  timeoutMinutes.value = String(next);
  timeoutNumber.value = String(next);
  timeoutValue.textContent = String(next);
}

async function loadPrefs() {
  const response = await sendMessage({ type: 'GET_PREFS' });
  const prefs = response && response.prefs ? response.prefs : {};

  autoSleep.checked = prefs.autoSleep !== false;
  syncTimeout(prefs.timeoutMinutes || 30);
  skipAudible.checked = prefs.skipAudible !== false;
  skipPinned.checked = prefs.skipPinned !== false;
  whitelist.value = renderPatterns(prefs.whitelist);
  blacklist.value = renderPatterns(prefs.blacklist);
}

function showSaved() {
  saveStatus.textContent = 'Saved ✓';
  saveStatus.classList.remove('is-visible');
  void saveStatus.offsetWidth;
  saveStatus.classList.add('is-visible');
}

timeoutMinutes.addEventListener('input', () => syncTimeout(timeoutMinutes.value));
timeoutNumber.addEventListener('input', () => syncTimeout(timeoutNumber.value));

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  saveButton.disabled = true;

  const prefs = {
    autoSleep: autoSleep.checked,
    timeoutMinutes: clampTimeout(timeoutNumber.value),
    skipAudible: skipAudible.checked,
    skipPinned: skipPinned.checked,
    whitelist: parsePatterns(whitelist.value),
    blacklist: parsePatterns(blacklist.value),
  };

  await sendMessage({ type: 'SAVE_PREFS', prefs });
  syncTimeout(prefs.timeoutMinutes);
  showSaved();
  saveButton.disabled = false;
});

document.addEventListener('DOMContentLoaded', loadPrefs);
