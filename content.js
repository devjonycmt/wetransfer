let isAutomating = false;
let isLoopRunning = false;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function log(...args) {
  console.log("[WeTransfer Auto Sender]", ...args);
}

// Clean React/SPA input setter (kept simple so form & email chips stay intact)
function setNativeValue(element, value) {
  if (!element) return false;
  element.focus();

  const proto = Object.getPrototypeOf(element);
  const valueSetter = Object.getOwnPropertyDescriptor(element, "value")?.set;
  const protoSetter = Object.getOwnPropertyDescriptor(proto, "value")?.set;

  if (protoSetter && valueSetter !== protoSetter) {
    protoSetter.call(element, value);
  } else if (valueSetter) {
    valueSetter.call(element, value);
  } else {
    element.value = value;
  }

  element.dispatchEvent(
    new Event("input", { bubbles: true, cancelable: true }),
  );
  element.dispatchEvent(
    new Event("change", { bubbles: true, cancelable: true }),
  );
  return true;
}

// Clear existing text in Title input if any, then set extension Title cleanly
async function setTitleClean(titleField, desiredTitle) {
  if (!titleField || !desiredTitle) return false;

  titleField.focus();
  const existing = (titleField.value || "").trim();
  if (existing.length > 0) {
    setNativeValue(titleField, "");
    await sleep(150);
  }

  setNativeValue(titleField, desiredTitle);
  await sleep(250);
  return true;
}

function findFieldByKeywords(keywords) {
  const candidates = Array.from(
    document.querySelectorAll(
      'input:not([type="file"]):not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), textarea',
    ),
  );

  for (const el of candidates) {
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) continue;

    const attrs = [
      el.getAttribute("placeholder") || "",
      el.getAttribute("aria-label") || "",
      el.getAttribute("name") || "",
      el.getAttribute("id") || "",
      el.getAttribute("data-testid") || "",
    ]
      .join(" ")
      .toLowerCase();

    if (keywords.some((kw) => attrs.includes(kw.toLowerCase()))) {
      return el;
    }

    const parentText = (
      el.closest("label, div")?.innerText || ""
    ).toLowerCase();
    if (
      parentText.length < 80 &&
      keywords.some((kw) => parentText.includes(kw.toLowerCase()))
    ) {
      return el;
    }
  }
  return null;
}

function findButtonByText(texts) {
  const els = Array.from(
    document.querySelectorAll('button, a, [role="button"]'),
  );
  for (const el of els) {
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) continue;
    const txt = (el.innerText || el.textContent || "").trim().toLowerCase();
    if (!txt) continue;
    if (
      texts.some(
        (t) => txt === t.toLowerCase() || txt.includes(t.toLowerCase()),
      )
    ) {
      return el;
    }
  }
  return null;
}

function dataURLtoFile(dataurl, filename, mimeType) {
  const arr = dataurl.split(",");
  const bstr = atob(arr[1]);
  let n = bstr.length;
  const u8arr = new Uint8Array(n);
  while (n--) {
    u8arr[n] = bstr.charCodeAt(n);
  }
  return new File([u8arr], filename, { type: mimeType || "image/png" });
}

function updateModalUI(state) {
  const remEl = document.getElementById("wtModalRemaining");
  const sentEl = document.getElementById("wtModalSent");
  const statusEl = document.getElementById("wtModalStatus");
  const fileInfoEl = document.getElementById("wtModalFileInfo");

  if (remEl && Array.isArray(state.emails)) {
    remEl.textContent = state.emails.length;
  }
  if (sentEl && typeof state.sentCount === "number") {
    sentEl.textContent = state.sentCount;
  }
  if (fileInfoEl && state.fileName) {
    fileInfoEl.textContent = `File: ${state.fileName}`;
  }
  if (statusEl) {
    if (state.isRunning) {
      statusEl.textContent = "Running...";
      statusEl.style.color = "#fbbf24";
    } else {
      statusEl.textContent = "Idle";
      statusEl.style.color = "#10b981";
    }
  }
}

async function attachFile(data) {
  let fileInput = document.querySelector('input[type="file"]');

  if (!fileInput) {
    const addFilesBtn = findButtonByText(["add files"]);
    if (addFilesBtn) {
      log('Clicking "Add files" button...');
      addFilesBtn.click();
      await sleep(1500);
      fileInput = document.querySelector('input[type="file"]');
    }
  }

  if (!fileInput || !data.fileData) {
    log("File input or saved image data not found.");
    return false;
  }

  const file = dataURLtoFile(
    data.fileData,
    data.fileName || "image.png",
    data.fileType || "image/png",
  );

  const dt = new DataTransfer();
  dt.items.add(file);
  fileInput.files = dt.files;

  fileInput.dispatchEvent(new Event("input", { bubbles: true }));
  fileInput.dispatchEvent(new Event("change", { bubbles: true }));

  log("Attached file:", file.name);
  await sleep(2500);
  return true;
}

async function fillEmails(batchEmails) {
  const emailField = findFieldByKeywords(["email to", "recipient", "email"]);
  if (!emailField) {
    log('"Email to" field not found.');
    return false;
  }

  for (const mail of batchEmails) {
    if (!isAutomating) return false;
    setNativeValue(emailField, mail);
    await sleep(300);

    for (const keyInfo of [
      { key: "Enter", code: "Enter", keyCode: 13 },
      { key: ",", code: "Comma", keyCode: 188 },
    ]) {
      emailField.dispatchEvent(
        new KeyboardEvent("keydown", {
          ...keyInfo,
          which: keyInfo.keyCode,
          bubbles: true,
          cancelable: true,
        }),
      );
      emailField.dispatchEvent(
        new KeyboardEvent("keypress", {
          ...keyInfo,
          which: keyInfo.keyCode,
          bubbles: true,
          cancelable: true,
        }),
      );
      emailField.dispatchEvent(
        new KeyboardEvent("keyup", {
          ...keyInfo,
          which: keyInfo.keyCode,
          bubbles: true,
          cancelable: true,
        }),
      );
    }
    await sleep(400);
  }

  log("Filled emails:", batchEmails);
  return true;
}

async function waitForAndClickSendAnother(maxWaitMs = 180000) {
  const startTime = Date.now();

  while (isAutomating && Date.now() - startTime < maxWaitMs) {
    const candidates = Array.from(
      document.querySelectorAll('button, a, [role="button"]'),
    );
    const btn = candidates.find((el) => {
      const rect = el.getBoundingClientRect();
      const visible = rect.width > 0 && rect.height > 0 && !el.disabled;
      const txt = (el.innerText || el.textContent || "").trim().toLowerCase();
      return (
        visible &&
        (txt.includes("send another") || txt.includes("send another?"))
      );
    });

    if (btn) {
      log('"Send another?" button appeared. Waiting 5s before clicking...');
      await sleep(5000);
      if (!isAutomating) return false;
      log('Clicking "Send another?" now...');
      btn.scrollIntoView({ block: "center", behavior: "instant" });
      btn.click();
      return true;
    }

    await sleep(2000);
  }

  return false;
}

async function runAutomation() {
  if (isLoopRunning) return;
  isLoopRunning = true;

  try {
    while (isAutomating) {
      const data = await chrome.storage.local.get([
        "emails",
        "title",
        "message",
        "fileData",
        "fileName",
        "fileType",
        "sentCount",
        "isRunning",
      ]);

      updateModalUI(data);

      if (!data.isRunning || !isAutomating) {
        log("Stopped by user.");
        break;
      }

      if (!data.emails || data.emails.length === 0) {
        log("No emails left. Waiting 5s before finishing...");
        await sleep(5000);
        await chrome.storage.local.set({ isRunning: false });
        updateModalUI({ ...data, isRunning: false });
        isAutomating = false;
        break;
      }

      // 1. Click "Send another?" if already present from an interrupted state
      const existingSendAnother = findButtonByText([
        "send another?",
        "send another",
      ]);
      if (existingSendAnother) {
        log('Waiting 5s before clicking existing "Send another?"...');
        await sleep(5000);
        existingSendAnother.click();
        await sleep(2000);
      }

      // 2. Attach file
      const attached = await attachFile(data);
      if (!attached) {
        log("Retrying file attach in 3s...");
        await sleep(3000);
        continue;
      }

      // 3. Fill up to 5 emails
      const batchEmails = data.emails.slice(0, 3);
      const remainingEmails = data.emails.slice(3);

      const emailsOk = await fillEmails(batchEmails);
      if (!emailsOk) {
        log("Retrying email fill in 3s...");
        await sleep(3000);
        continue;
      }

      // 4. Check Title field, clear if present, and set extension Title
      const desiredTitle = (data.title || "").trim();
      if (desiredTitle) {
        const titleField = findFieldByKeywords(["title"]);
        if (titleField) {
          await setTitleClean(titleField, desiredTitle);
          log("Title set to:", desiredTitle);
          await sleep(300);
        }
      }

      // 5. Fill Message
      if (data.message) {
        const messageField = findFieldByKeywords(["message"]);
        if (messageField) {
          setNativeValue(messageField, data.message);
          log("Filled message:", data.message);
          await sleep(300);
        }
      }

      // 6. Click Transfer button
      await sleep(1000);
      const transferBtn = findButtonByText(["transfer"]);
      if (!transferBtn || transferBtn.disabled) {
        log("Transfer button not ready or disabled. Retrying in 3s...");
        await sleep(3000);
        continue;
      }

      log("Clicking Transfer...");
      transferBtn.click();

      const nextSentCount = (data.sentCount || 0) + batchEmails.length;
      await chrome.storage.local.set({
        emails: remainingEmails,
        sentCount: nextSentCount,
      });
      updateModalUI({
        ...data,
        emails: remainingEmails,
        sentCount: nextSentCount,
      });

      // 7. Wait until "Send another?" appears, wait 5s, click it, then continue next loop without refresh
      log(
        'Waiting for transfer to finish and "Send another?" button to appear...',
      );
      const clickedNext = await waitForAndClickSendAnother(180000);

      if (clickedNext && isAutomating) {
        log('Clicked "Send another?". Continuing without page refresh...');
        await sleep(1500);
      }

      if (isAutomating) {
        log('Timed out waiting for "Send another?". Retrying loop...');
      }
    }
  } finally {
    isLoopRunning = false;
  }
}

function createControlModal() {
  if (document.getElementById("wtAutoSenderModal")) return;

  const modal = document.createElement("div");
  modal.id = "wtAutoSenderModal";
  modal.style.cssText = `
    position: fixed;
    top: 72px;
    right: 20px;
    width: 310px;
    background: #0f172a;
    color: #f8fafc;
    border: 1px solid #334155;
    border-radius: 10px;
    box-shadow: 0 12px 30px rgba(0, 0, 0, 0.55);
    z-index: 999999;
    font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
    font-size: 12px;
    overflow: hidden;
  `;

  modal.innerHTML = `
    <div id="wtModalHeader" style="
      background: #1e293b;
      padding: 10px 12px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      cursor: move;
      border-bottom: 1px solid #334155;
      user-select: none;
    ">
      <strong style="color: #38bdf8; font-size: 13px;">WeTransfer Auto Control</strong>
      <div style="display: flex; gap: 6px;">
        <button id="wtMinBtn" title="Minimize" style="
          background: #334155; color: #f8fafc; border: none; border-radius: 4px;
          padding: 2px 8px; cursor: pointer; font-weight: bold;
        ">—</button>
      </div>
    </div>

    <div id="wtModalBody" style="padding: 12px;">
      <label style="display:block; color:#94a3b8; margin-bottom:4px;">Image File:</label>
      <input type="file" id="wtModalFile" accept="image/*" style="width:100%; font-size:11px; color:#e2e8f0; margin-bottom:4px;">
      <div id="wtModalFileInfo" style="font-size:11px; color:#38bdf8; margin-bottom:8px;">No file selected</div>

      <label style="display:block; color:#94a3b8; margin-bottom:4px;">Emails (one per line):</label>
      <textarea id="wtModalEmails" rows="4" placeholder="mail1@gmail.com&#10;mail2@gmail.com" style="
        width:100%; box-sizing:border-box; background:#1e293b; color:#f1f5f9;
        border:1px solid #334155; border-radius:6px; padding:6px; font-size:11px; resize:vertical;
      "></textarea>

      <label style="display:block; color:#94a3b8; margin:8px 0 4px;">Title (replaces existing):</label>
      <input type="text" id="wtModalTitle" placeholder="Enter title" style="
        width:100%; box-sizing:border-box; background:#1e293b; color:#f1f5f9;
        border:1px solid #334155; border-radius:6px; padding:6px; font-size:11px;
      ">

      <label style="display:block; color:#94a3b8; margin:8px 0 4px;">Message:</label>
      <textarea id="wtModalMessage" rows="2" placeholder="Enter message" style="
        width:100%; box-sizing:border-box; background:#1e293b; color:#f1f5f9;
        border:1px solid #334155; border-radius:6px; padding:6px; font-size:11px; resize:vertical;
      "></textarea>

      <div style="
        display:flex; justify-content:space-between; background:#1e293b;
        padding:6px 8px; border-radius:6px; margin-top:10px; font-size:11px;
      ">
        <span>Remaining: <strong id="wtModalRemaining">0</strong></span>
        <span>Sent: <strong id="wtModalSent">0</strong></span>
        <span id="wtModalStatus" style="color:#10b981; font-weight:600;">Idle</span>
      </div>

      <div style="display:flex; gap:8px; margin-top:10px;">
        <button id="wtModalStart" style="
          flex:1; background:#2563eb; color:#fff; border:none; border-radius:6px;
          padding:8px; font-weight:600; cursor:pointer;
        ">Start Auto</button>
        <button id="wtModalStop" style="
          flex:1; background:#dc2626; color:#fff; border:none; border-radius:6px;
          padding:8px; font-weight:600; cursor:pointer;
        ">Stop</button>
      </div>
    </div>
  `;

  document.body.appendChild(modal);

  const fileEl = document.getElementById("wtModalFile");
  const emailsEl = document.getElementById("wtModalEmails");
  const titleEl = document.getElementById("wtModalTitle");
  const messageEl = document.getElementById("wtModalMessage");
  const startBtn = document.getElementById("wtModalStart");
  const stopBtn = document.getElementById("wtModalStop");
  const minBtn = document.getElementById("wtMinBtn");
  const bodyEl = document.getElementById("wtModalBody");
  const headerEl = document.getElementById("wtModalHeader");

  async function persistFormFields() {
    const emails = emailsEl.value
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    const title = titleEl.value;
    const message = messageEl.value;
    await chrome.storage.local.set({ emails, title, message });
    document.getElementById("wtModalRemaining").textContent = emails.length;
  }

  chrome.storage.local.get(
    ["emails", "title", "message", "fileName", "sentCount", "isRunning"],
    (data) => {
      if (Array.isArray(data.emails)) emailsEl.value = data.emails.join("\n");
      if (typeof data.title === "string") titleEl.value = data.title;
      if (typeof data.message === "string") messageEl.value = data.message;
      updateModalUI(data);
    },
  );

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    if (changes.emails && Array.isArray(changes.emails.newValue)) {
      if (document.activeElement !== emailsEl) {
        emailsEl.value = changes.emails.newValue.join("\n");
      }
      document.getElementById("wtModalRemaining").textContent =
        changes.emails.newValue.length;
    }
    if (changes.sentCount && typeof changes.sentCount.newValue === "number") {
      document.getElementById("wtModalSent").textContent =
        changes.sentCount.newValue;
    }
    if (changes.isRunning) {
      const running = !!changes.isRunning.newValue;
      const statusEl = document.getElementById("wtModalStatus");
      if (statusEl) {
        statusEl.textContent = running ? "Running..." : "Idle";
        statusEl.style.color = running ? "#fbbf24" : "#10b981";
      }
    }
  });

  fileEl.addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      chrome.storage.local.set(
        {
          fileData: ev.target.result,
          fileName: file.name,
          fileType: file.type,
        },
        () => {
          document.getElementById("wtModalFileInfo").textContent =
            `File: ${file.name}`;
        },
      );
    };
    reader.readAsDataURL(file);
  });

  emailsEl.addEventListener("input", persistFormFields);
  titleEl.addEventListener("input", persistFormFields);
  messageEl.addEventListener("input", persistFormFields);

  startBtn.addEventListener("click", async () => {
    const emails = emailsEl.value
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    const title = titleEl.value.trim();
    const message = messageEl.value.trim();
    const existing = await chrome.storage.local.get(["fileData", "sentCount"]);

    if (!existing.fileData) {
      alert("Please select an image file first.");
      return;
    }
    if (emails.length === 0) {
      alert("Please enter at least one email.");
      return;
    }

    await chrome.storage.local.set({ emails, title, message, isRunning: true });
    isAutomating = true;
    updateModalUI({
      emails,
      sentCount: existing.sentCount || 0,
      isRunning: true,
    });
    runAutomation();
  });

  stopBtn.addEventListener("click", async () => {
    isAutomating = false;
    await chrome.storage.local.set({ isRunning: false });
    const curr = await chrome.storage.local.get(["emails", "sentCount"]);
    updateModalUI({ ...curr, isRunning: false });
  });

  minBtn.addEventListener("click", () => {
    const hidden = bodyEl.style.display === "none";
    bodyEl.style.display = hidden ? "block" : "none";
    minBtn.textContent = hidden ? "—" : "+";
  });

  let isDragging = false;
  let offsetX = 0;
  let offsetY = 0;

  headerEl.addEventListener("mousedown", (e) => {
    if (e.target === minBtn) return;
    isDragging = true;
    const rect = modal.getBoundingClientRect();
    offsetX = e.clientX - rect.left;
    offsetY = e.clientY - rect.top;
  });

  document.addEventListener("mousemove", (e) => {
    if (!isDragging) return;
    modal.style.left = `${Math.max(0, e.clientX - offsetX)}px`;
    modal.style.top = `${Math.max(0, e.clientY - offsetY)}px`;
    modal.style.right = "auto";
  });

  document.addEventListener("mouseup", () => {
    isDragging = false;
  });
}

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.action === "START") {
    isAutomating = true;
    runAutomation();
  } else if (msg.action === "STOP") {
    isAutomating = false;
  }
});

createControlModal();

chrome.storage.local.get(["isRunning"], (data) => {
  if (data.isRunning) {
    log("Resuming running state on page load...");
    isAutomating = true;
    setTimeout(runAutomation, 2500);
  }
});
