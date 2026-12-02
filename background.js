chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get(["sentCount"], (data) => {
    chrome.storage.local.set({
      isRunning: false,
      sentCount: typeof data.sentCount === "number" ? data.sentCount : 0,
    });
  });
});
