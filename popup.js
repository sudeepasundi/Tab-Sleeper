const tabList = document.getElementById('tabList');
const sleepAllButton = document.getElementById('sleepAllButton');
const optionsButton = document.getElementById('optionsButton');
const refreshButton = document.getElementById('refreshButton');

function sendMessage(message) {
  return chrome.runtime.sendMessage(message);
}

function createFavicon(tab) {
  const img = document.createElement('img');
  img.className = 'favicon';
  img.alt = '';
  img.width = 16;
  img.height = 16;

  if (tab.favIconUrl) {
    img.src = tab.favIconUrl;
  } else {
    img.src = 'icons/icon16.png';
  }

  return img;
}

function createTabRow(tab) {
  const sleeping = Boolean(tab.sleeping || tab.discarded);
  const row = document.createElement('article');
  row.className = `tab-row${sleeping ? ' is-sleeping' : ''}`;

  const title = document.createElement('div');
  title.className = 'tab-title';
  title.textContent = tab.title || tab.url || 'Untitled tab';
  title.title = tab.title || tab.url || 'Untitled tab';

  const status = document.createElement('span');
  status.className = `status ${sleeping ? 'sleeping' : 'active'}`;
  status.textContent = sleeping ? '💤 sleeping' : 'active';

  const action = document.createElement('button');
  action.type = 'button';
  action.className = 'row-action';
  action.textContent = sleeping ? 'Wake' : 'Sleep';
  action.addEventListener('click', async () => {
    action.disabled = true;
    await sendMessage({ type: sleeping ? 'WAKE_TAB' : 'SLEEP_TAB', tabId: tab.id });
    await renderTabs();
  });

  row.append(createFavicon(tab), title, status, action);
  return row;
}

async function renderTabs() {
  tabList.textContent = '';
  const loading = document.createElement('div');
  loading.className = 'empty-state';
  loading.textContent = 'Loading tabs...';
  tabList.append(loading);

  const response = await sendMessage({ type: 'GET_TAB_STATES' });
  const tabs = Array.isArray(response && response.tabs) ? response.tabs : [];

  tabList.textContent = '';
  if (!tabs.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = 'No tabs found.';
    tabList.append(empty);
    return;
  }

  tabs.forEach((tab) => tabList.append(createTabRow(tab)));
}

sleepAllButton.addEventListener('click', async () => {
  sleepAllButton.disabled = true;
  const currentWindow = await chrome.windows.getCurrent();
  await sendMessage({ type: 'SLEEP_ALL_WINDOW', windowId: currentWindow.id });
  await renderTabs();
  sleepAllButton.disabled = false;
});

optionsButton.addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
});

refreshButton.addEventListener('click', renderTabs);

document.addEventListener('DOMContentLoaded', renderTabs);
