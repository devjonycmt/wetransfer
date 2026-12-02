document.addEventListener("DOMContentLoaded", () => {
  const fileInput = document.getElementById("fileInput");
  const savedFileName = document.getElementById("savedFileName");
  const emailsInput = document.getElementById("emailsInput");
  const titleInput = document.getElementById("titleInput");
  const messageInput = document.getElementById("messageInput");
  const remainingCount = document.getElementById("remainingCount");
  const sentCount = document.getElementById("sentCount");
  const statusEl = document.getElementById("status");
  const startBtn = document.getElementById("startBtn");
  const stopBtn = document.getElementById("stopBtn");

  function syncUI(data) {
    if (Array.isArray(data.emails)) {
      if (document.activeElement !== emailsInput) {
        emailsInput.value = data.emails.join("\n");
      }
      remainingCount.textContent = data.emails.length;
    }
    if (
      typeof data.title === "string" &&
      document.activeElement !== titleInput
    ) {
      titleInput.value = data.title;
    }
    if (
      typeof data.message === "string" &&
      document.activeElement !== messageInput
    ) {
      messageInput.value = data.message;
    }
    if (data.fileName) {
      savedFileName.textContent = `Saved: ${data.fileName}`;
    }
    if (typeof data.sentCount === "number") {
      sentCount.textContent = data.sentCount;
    }
    if (data.isRunning) {
      statusEl.textContent = "Running...";
      statusEl.style.color = "#fbbf24";
    } else {
      statusEl.textContent = "Ready";
      statusEl.style.color = "#10b981";
    }
  }

  chrome.storage.local.get(
    ["emails", "title", "message", "fileName", "sentCount", "isRunning"],
    syncUI,
  );

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    const updated = {};
    for (const key of Object.keys(changes)) {
      updated[key] = changes[key].newValue;
    }
    syncUI(updated);
  });

  async function saveDraftFields() {
    const emails = emailsInput.value
      .split("\n")
      .map((e) => e.trim())
      .filter(Boolean);
    const title = titleInput.value;
    const message = messageInput.value;
    await chrome.storage.local.set({ emails, title, message });
    remainingCount.textContent = emails.length;
  }

  fileInput.addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function (event) {
      chrome.storage.local.set(
        {
          fileData: event.target.result,
          fileName: file.name,
          fileType: file.type,
        },
        () => {
          savedFileName.textContent = `Saved: ${file.name}`;
        },
      );
    };
    reader.readAsDataURL(file);
  });

  emailsInput.addEventListener("input", saveDraftFields);
  titleInput.addEventListener("input", saveDraftFields);
  messageInput.addEventListener("input", saveDraftFields);

  startBtn.addEventListener("click", () => {
    const emails = emailsInput.value
      .split("\n")
      .map((e) => e.trim())
      .filter(Boolean);
    const title = titleInput.value.trim();
    const message = messageInput.value.trim();

    if (emails.length === 0) {
      statusEl.textContent = "Please enter at least 1 email!";
      statusEl.style.color = "#ef4444";
      return;
    }

    chrome.storage.local.get(["fileData"], (res) => {
      if (!res.fileData) {
        statusEl.textContent = "Please select an image file first!";
        statusEl.style.color = "#ef4444";
        return;
      }

      chrome.storage.local.set(
        {
          emails,
          title,
          message,
          isRunning: true,
        },
        () => {
          statusEl.textContent = "Running...";
          statusEl.style.color = "#fbbf24";
          sendMessageToTab({ action: "START" });
        },
      );
    });
  });

  stopBtn.addEventListener("click", () => {
    chrome.storage.local.set({ isRunning: false }, () => {
      statusEl.textContent = "Stopped.";
      statusEl.style.color = "#ef4444";
      sendMessageToTab({ action: "STOP" });
    });
  });

  function sendMessageToTab(msg) {
    chrome.tabs.query({ active: true, currentWindow: true }, async (tabs) => {
      const tab = tabs[0];
      if (!tab || !tab.url || !tab.url.includes("wetransfer.com")) {
        statusEl.textContent = "Open wetransfer.com first!";
        statusEl.style.color = "#ef4444";
        return;
      }

      try {
        await chrome.tabs.sendMessage(tab.id, msg);
      } catch (err) {
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ["content.js"],
        });
        setTimeout(() => {
          chrome.tabs.sendMessage(tab.id, msg);
        }, 500);
      }
    });
  }
});
