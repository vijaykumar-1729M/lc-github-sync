document.addEventListener("DOMContentLoaded", async () => {
  const keys = [
    "username",
    "repo",
    "branch",
    "token",
    "acceptedOnly",
    "difficultyFolders",
    "updateReadme",
    "ghConnected",
    "ghStatusText",
    "lastSubmission"
  ];

  const data = await chrome.storage.local.get(keys);

  if (data.username) document.getElementById("username").value = data.username;
  if (data.repo) document.getElementById("repo").value = data.repo;
  if (data.branch) document.getElementById("branch").value = data.branch;
  if (data.token) document.getElementById("token").value = data.token;
  if (typeof data.acceptedOnly === "boolean") {
    document.getElementById("acceptedOnly").checked = data.acceptedOnly;
  }
  if (typeof data.difficultyFolders === "boolean") {
    document.getElementById("difficultyFolders").checked = data.difficultyFolders;
  }
  if (typeof data.updateReadme === "boolean") {
    document.getElementById("updateReadme").checked = data.updateReadme;
  }

  setConnectionUI(Boolean(data.ghConnected), data.ghStatusText);
  renderCapturedSubmission(data.lastSubmission);

  document.getElementById("saveBtn").addEventListener("click", async () => {
    const config = {
      username: document.getElementById("username").value.trim(),
      repo: document.getElementById("repo").value.trim(),
      branch: document.getElementById("branch").value.trim() || "main",
      token: document.getElementById("token").value.trim(),
      acceptedOnly: document.getElementById("acceptedOnly").checked,
      difficultyFolders: document.getElementById("difficultyFolders").checked,
      updateReadme: document.getElementById("updateReadme").checked
    };

    if (!config.username || !config.repo || !config.token) {
      setConnectionUI(false, "Fill username, repo & token");
      return;
    }

    setConnectionUI(false, "Verifying...");

    chrome.runtime.sendMessage({ type: "VERIFY_GITHUB", config }, async (res) => {
      const ok = Boolean(res?.ok);
      const statusText = res?.message || (ok ? "Connected" : "Verification failed");

      await chrome.storage.local.set({
        ...config,
        ghConnected: ok,
        ghStatusText: statusText
      });

      setConnectionUI(ok, statusText);
    });
  });
});

function setConnectionUI(connected, message) {
  const badge = document.getElementById("ghStatus");
  badge.textContent = message || (connected ? "Connected" : "Not Connected");
  badge.className = `badge ${connected ? "connected" : "disconnected"}`;
}

function renderCapturedSubmission(sub) {
  if (!sub) return;

  const details = document.getElementById("captureDetails");
  const codeEl = document.getElementById("captureCode");
  const statusClass = sub.uploadOk ? "connected" : "disconnected";
  const linkHtml = sub.htmlUrl
    ? ` — <a href="${sub.htmlUrl}" target="_blank" style="color:#58a6ff;">View on GitHub</a>`
    : "";
  const titleLabel = sub.questionId ? `#${sub.questionId} ${sub.problemTitle}` : sub.problemTitle;
  const statsLine =
    sub.runtime && sub.runtime !== "N/A" ? `${sub.runtime} | ${sub.memory}` : "";

  details.innerHTML = `
    <div><strong>Problem:</strong> ${titleLabel} (${sub.difficulty})</div>
    <div><strong>Language:</strong> ${sub.language}${statsLine ? ` — ${statsLine}` : ""}</div>
    <div><strong>GitHub Path:</strong> <code>${sub.filePath}</code></div>
    <div><strong>Sync Status:</strong> <span class="badge ${statusClass}">${sub.uploadStatus || "Captured"}</span>${linkHtml}</div>
  `;

  codeEl.hidden = false;
  codeEl.textContent = sub.code;
}