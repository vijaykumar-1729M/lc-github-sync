const LANGUAGE_EXTENSIONS = {
  python: "py",
  python3: "py",
  java: "java",
  cpp: "cpp",
  "c++": "cpp",
  c: "c",
  csharp: "cs",
  "c#": "cs",
  javascript: "js",
  typescript: "ts",
  go: "go",
  golang: "go",
  rust: "rs",
  kotlin: "kt",
  swift: "swift",
  ruby: "rb",
  php: "php",
  scala: "scala"
};

const HASH_COMMENT_EXTS = new Set(["py", "rb"]);

function buildGitHubHeaders(token, includeJson = false) {
  const cleanToken = (token || "").trim();
  const authScheme = cleanToken.startsWith("ghp_") ? "token" : "Bearer";
  const headers = {
    Authorization: `${authScheme} ${cleanToken}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28"
  };
  if (includeJson) {
    headers["Content-Type"] = "application/json";
  }
  return headers;
}

function toBase64Unicode(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64Unicode(base64Str) {
  const clean = (base64Str || "").replace(/\s+/g, "");
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "VERIFY_GITHUB") {
    verifyGitHubConnection(message.config).then(sendResponse);
    return true;
  }

  if (message.type === "LEETCODE_ACCEPTED") {
    handleAndUploadSubmission(message.payload).then(sendResponse);
    return true;
  }
});

async function verifyGitHubConnection({ username, repo, token }) {
  try {
    const response = await fetch(
      `https://api.github.com/repos/${username.trim()}/${repo.trim()}`,
      { headers: buildGitHubHeaders(token) }
    );

    if (!response.ok) {
      return {
        ok: false,
        message: `Error ${response.status}: Check username, repo, or token`
      };
    }

    const scopes = response.headers.get("X-OAuth-Scopes") || "";
    if (
      token.trim().startsWith("ghp_") &&
      !scopes.split(",").map((s) => s.trim()).includes("repo")
    ) {
      return {
        ok: false,
        message: "Classic token missing 'repo' scope"
      };
    }

    const repoData = await response.json();
    if (repoData.permissions && repoData.permissions.push === false) {
      return {
        ok: false,
        message: "Token lacks write access to this repo"
      };
    }

    return {
      ok: true,
      message: `Connected (${repoData.full_name})`
    };
  } catch (error) {
    return {
      ok: false,
      message: "Network error connecting to GitHub"
    };
  }
}

function buildSolutionWithHeader(payload, ext, problemTitle) {
  const prefix = HASH_COMMENT_EXTS.has(ext) ? "#" : "//";
  const dateStr = new Date().toISOString().split("T")[0];
  const problemLabel = payload.questionId
    ? `${payload.questionId}. ${problemTitle}`
    : problemTitle;
  const topicsLine =
    payload.topics && payload.topics.length ? payload.topics.join(", ") : "General";
  const runtimeStr = payload.runtimePercentile
    ? `${payload.runtime} (Beats ${payload.runtimePercentile})`
    : payload.runtime || "N/A";
  const memoryStr = payload.memoryPercentile
    ? `${payload.memory} (Beats ${payload.memoryPercentile})`
    : payload.memory || "N/A";

  const headerLines = [
    `${prefix} Problem: ${problemLabel}`,
    `${prefix} Link: https://leetcode.com/problems/${payload.slug}/`,
    `${prefix} Difficulty: ${payload.difficulty}`,
    `${prefix} Topics: ${topicsLine}`,
    `${prefix} Language: ${payload.language} | Runtime: ${runtimeStr} | Memory: ${memoryStr}`,
    `${prefix} Solved: ${dateStr}`,
    ""
  ];

  return `${headerLines.join("\n")}\n${payload.code.trim()}\n`;
}

function stripHeaderComments(fileText, ext) {
  const prefix = HASH_COMMENT_EXTS.has(ext) ? "#" : "//";
  const lines = fileText.split(/\r?\n/);
  let i = 0;
  while (i < lines.length && (lines[i].startsWith(prefix) || lines[i].trim() === "")) {
    i++;
  }
  return lines.slice(i).join("\n").trim();
}

async function handleAndUploadSubmission(payload) {
  const config = await chrome.storage.local.get([
    "username",
    "repo",
    "branch",
    "token",
    "difficultyFolders",
    "updateReadme"
  ]);

  const useDifficultyFolders = config.difficultyFolders !== false;
  const shouldUpdateReadme = config.updateReadme !== false;
  const branch = (config.branch || "main").trim();
  const username = (config.username || "").trim();
  const repo = (config.repo || "").trim();
  const token = (config.token || "").trim();

  const formattedFileSlug = payload.slug
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("-");

  const normalizedLang = (payload.language || "").toLowerCase().replace(/\s+/g, "");
  const ext = LANGUAGE_EXTENSIONS[normalizedLang] || "txt";
  const fileName = `${formattedFileSlug}.${ext}`;
  const filePath = useDifficultyFolders ? `${payload.difficulty}/${fileName}` : fileName;
  const problemTitle = payload.title || formattedFileSlug.replace(/-/g, " ");

  const lastSubmission = {
    ...payload,
    problemTitle,
    filePath,
    timestamp: new Date().toISOString(),
    uploadStatus: "Uploading...",
    uploadOk: false,
    htmlUrl: ""
  };

  await chrome.storage.local.set({ lastSubmission });

  if (!username || !repo || !token) {
    lastSubmission.uploadStatus = "Skipped: GitHub not configured";
    await chrome.storage.local.set({ lastSubmission });
    return { ok: false, lastSubmission };
  }

  try {
    const readHeaders = buildGitHubHeaders(token, false);
    const writeHeaders = buildGitHubHeaders(token, true);

    let branchExists = false;
    const branchRes = await fetch(
      `https://api.github.com/repos/${username}/${repo}/branches/${encodeURIComponent(branch)}`,
      { method: "GET", headers: readHeaders }
    );
    if (branchRes.ok) {
      branchExists = true;
    }

    const apiUrl = `https://api.github.com/repos/${username}/${repo}/contents/${filePath}`;

    let existingSha = null;
    let existingHtmlUrl = "";
    if (branchExists) {
      const getRes = await fetch(`${apiUrl}?ref=${encodeURIComponent(branch)}`, {
        method: "GET",
        headers: readHeaders
      });
      if (getRes.ok) {
        const existingData = await getRes.json();
        existingSha = existingData.sha || null;
        existingHtmlUrl = existingData.html_url || "";

        if (existingData.content) {
          const decodedExisting = fromBase64Unicode(existingData.content);
          const existingPureCode = stripHeaderComments(decodedExisting, ext);
          if (existingPureCode === payload.code.trim()) {
            lastSubmission.uploadStatus = "Skipped (Identical solution already synced)";
            lastSubmission.uploadOk = true;
            lastSubmission.htmlUrl = existingHtmlUrl;
            await chrome.storage.local.set({ lastSubmission });
            return { ok: true, lastSubmission };
          }
        }
      }
    }

    const finalContent = buildSolutionWithHeader(payload, ext, problemTitle);
    const metricsTag =
      payload.runtime && payload.runtime !== "N/A"
        ? ` | ${payload.runtime}, ${payload.memory}`
        : "";
    const commitMessage = existingSha
      ? `Update ${problemTitle} (${payload.difficulty}) - ${payload.language}${metricsTag}`
      : `Add ${problemTitle} (${payload.difficulty}) - ${payload.language}${metricsTag}`;

    const body = {
      message: commitMessage,
      content: toBase64Unicode(finalContent)
    };

    if (branchExists) {
      body.branch = branch;
    }
    if (existingSha) {
      body.sha = existingSha;
    }

    const putRes = await fetch(apiUrl, {
      method: "PUT",
      headers: writeHeaders,
      body: JSON.stringify(body)
    });

    if (!putRes.ok) {
      const errJson = await putRes.json().catch(() => ({}));
      lastSubmission.uploadStatus = `Upload failed (${putRes.status}): ${errJson.message || "API error"}`;
      lastSubmission.uploadOk = false;
      await chrome.storage.local.set({ lastSubmission });
      return { ok: false, lastSubmission };
    }

    const putData = await putRes.json();
    lastSubmission.uploadStatus = existingSha ? "Updated on GitHub" : "Uploaded to GitHub";
    lastSubmission.uploadOk = true;
    lastSubmission.htmlUrl = putData.content?.html_url || "";

    await chrome.storage.local.set({ lastSubmission });

    if (shouldUpdateReadme) {
      await updateReadmeProgress({
        username,
        repo,
        branch,
        readHeaders,
        writeHeaders,
        entry: {
          questionId: payload.questionId || "-",
          title: problemTitle,
          slug: payload.slug,
          difficulty: payload.difficulty,
          topics: (payload.topics || []).slice(0, 3).join(", ") || "-",
          language: payload.language,
          runtime: payload.runtime || "-",
          filePath
        }
      });
    }

    return { ok: true, lastSubmission };
  } catch (err) {
    lastSubmission.uploadStatus = `Network error: ${err.message}`;
    lastSubmission.uploadOk = false;
    await chrome.storage.local.set({ lastSubmission });
    return { ok: false, lastSubmission };
  }
}

async function updateReadmeProgress({ username, repo, branch, readHeaders, writeHeaders, entry }) {
  try {
    const readmeUrl = `https://api.github.com/repos/${username}/${repo}/contents/README.md`;
    let readmeSha = null;
    const rowsMap = new Map();

    const getRes = await fetch(`${readmeUrl}?ref=${encodeURIComponent(branch)}`, {
      method: "GET",
      headers: readHeaders
    });

    if (getRes.ok) {
      const data = await getRes.json();
      readmeSha = data.sha || null;
      if (data.content) {
        const text = fromBase64Unicode(data.content);
        const lines = text.split(/\r?\n/);
        for (const line of lines) {
          // Parse existing table rows: | # | Problem | Difficulty | Topics | Solution | Runtime |
          if (line.startsWith("|") && !line.startsWith("| #") && !line.startsWith("| ---")) {
            const cells = line
              .split("|")
              .slice(1, -1)
              .map((c) => c.trim());
            if (cells.length >= 6) {
              const pathMatch = cells[4].match(/\(\.\/([^)]+)\)/);
              const key = pathMatch ? pathMatch[1] : `${cells[1]}-${cells[4]}`;
              rowsMap.set(key, {
                questionId: cells[0],
                titleCell: cells[1],
                difficulty: cells[2],
                topics: cells[3],
                solutionCell: cells[4],
                runtime: cells[5]
              });
            }
          }
        }
      }
    }

    rowsMap.set(entry.filePath, {
      questionId: entry.questionId,
      titleCell: `[${entry.title}](https://leetcode.com/problems/${entry.slug}/)`,
      difficulty: entry.difficulty,
      topics: entry.topics,
      solutionCell: `[${entry.language}](./${entry.filePath})`,
      runtime: entry.runtime
    });

    const allRows = Array.from(rowsMap.values()).sort((a, b) => {
      const numA = parseInt(a.questionId, 10);
      const numB = parseInt(b.questionId, 10);
      if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
      return a.titleCell.localeCompare(b.titleCell);
    });

    let easyCount = 0;
    let mediumCount = 0;
    let hardCount = 0;
    for (const r of allRows) {
      if (r.difficulty === "Easy") easyCount++;
      else if (r.difficulty === "Medium") mediumCount++;
      else if (r.difficulty === "Hard") hardCount++;
    }

    const mdLines = [
      "# LeetCode Daily DSA Solutions",
      "",
      `![Total](https://img.shields.io/badge/Total-${allRows.length}-blue) ![Easy](https://img.shields.io/badge/Easy-${easyCount}-brightgreen) ![Medium](https://img.shields.io/badge/Medium-${mediumCount}-orange) ![Hard](https://img.shields.io/badge/Hard-${hardCount}-red)`,
      "",
      "| # | Problem | Difficulty | Topics | Solution | Runtime |",
      "| --- | --- | --- | --- | --- | --- |",
      ...allRows.map(
        (r) =>
          `| ${r.questionId} | ${r.titleCell} | ${r.difficulty} | ${r.topics} | ${r.solutionCell} | ${r.runtime} |`
      ),
      ""
    ];

    const putBody = {
      message: `Docs: Update README.md (${entry.title})`,
      content: toBase64Unicode(mdLines.join("\n")),
      branch
    };
    if (readmeSha) {
      putBody.sha = readmeSha;
    }

    await fetch(readmeUrl, {
      method: "PUT",
      headers: writeHeaders,
      body: JSON.stringify(putBody)
    });
  } catch (e) {
    // Non-blocking: solution upload already succeeded
  }
}