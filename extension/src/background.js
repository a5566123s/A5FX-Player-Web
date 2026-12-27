const DEFAULT_TITLE = chrome.runtime.getManifest().action.default_title;
const localUrl = chrome.runtime.getURL("local.html");
const localRequests = new Map();

function isBilibiliVideoPage(url) {
  if (typeof url !== "string") {
    return false;
  }

  try {
    const page = new URL(url);
    return page.origin === "https://www.bilibili.com" &&
      page.protocol === "https:" &&
      page.pathname.startsWith("/video/");
  } catch {
    return false;
  }
}

async function activateOrCreateLocalTab(windowId) {
  // Reading extension contexts does not require access to users' browsing history.
  const [context] = await chrome.runtime.getContexts({
    contextTypes: ["TAB"], documentUrls: [localUrl], windowIds: [windowId]
  });
  if (context) {
    try {
      await chrome.tabs.update(context.tabId, {active: true});
      return;
    } catch (error) {
      // Only replace a tab that actually disappeared during the lookup.
      if (await chrome.tabs.get(context.tabId).catch(() => null)) throw error;
    }
  }
  await chrome.tabs.create({windowId, url: localUrl});
}

async function openLocal(tab) {
  const windowId = tab?.windowId ?? (await chrome.windows.getLastFocused()).id;
  if (!localRequests.has(windowId)) {
    const pending = activateOrCreateLocalTab(windowId)
      .catch(error => console.warn("A5FX Player 无法打开本地播放器", error))
      .finally(() => localRequests.delete(windowId));
    localRequests.set(windowId, pending);
  }
  return localRequests.get(windowId);
}

async function togglePlayer(tab) {
  const tabId = tab?.id;
  if (!Number.isInteger(tabId) || tabId < 0) {
    return;
  }

  let title = DEFAULT_TITLE;
  let badge = "";

  let result;
  try {
    const [injection] = await chrome.scripting.executeScript({
      target: { tabId, frameIds: [0] },
      world: "ISOLATED",
      files: ["content.js"]
    });
    result = injection?.result;
  } catch {
    // 注入被拒绝或页面已离开时，显示下方的通用提示。
  }

  if (result === "missing") {
    title = "A5FX Player 未找到可播放视频";
    badge = "无视频";
  } else if (result !== "on" && result !== "off") {
    title = "A5FX Player 无法切换播放器";
    badge = "失败";
  }

  // 标签页可能在更新提示之前关闭。
  await Promise.allSettled([
    chrome.action.setTitle({ tabId, title }),
    chrome.action.setBadgeText({ tabId, text: badge })
  ]);
}

chrome.action.onClicked.addListener(tab => {
  if (isBilibiliVideoPage(tab.url)) {
    return togglePlayer(tab);
  }
  return openLocal(tab);
});

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === "open-local") {
    return openLocal(tab);
  }
});
