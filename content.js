let lastCapturedSubmissionId = null;

window.addEventListener("message", async (event) => {
  if (event.source !== window || event.data?.source !== "LC_GITHUB_SYNC") {
    return;
  }

  if (event.data.type !== "SUBMISSION_ACCEPTED") {
    return;
  }

  const submission = event.data.data;
  if (!submission) return;

  const subId = String(
    submission.submission_id ||
      extractSubmissionIdFromUrl() ||
      Date.now()
  );

  if (subId === lastCapturedSubmissionId) {
    return;
  }

  const slug = extractProblemSlug();
  const meta = await fetchProblemMetadata(slug);
  const language =
    submission.pretty_lang ||
    submission.lang ||
    extractLanguageFromUI();

  const code = submission.code || extractCodeFromDOM();

  if (!code) {
    console.warn("[LC Sync] Could not extract submitted code.");
    return;
  }

  lastCapturedSubmissionId = subId;

  const runtime = submission.status_runtime || "N/A";
  const memory = submission.status_memory || "N/A";
  const runtimePercentile =
    typeof submission.runtime_percentile === "number"
      ? `${submission.runtime_percentile.toFixed(1)}%`
      : "";
  const memoryPercentile =
    typeof submission.memory_percentile === "number"
      ? `${submission.memory_percentile.toFixed(1)}%`
      : "";

  try {
    const response = await chrome.runtime.sendMessage({
      type: "LEETCODE_ACCEPTED",
      payload: {
        submissionId: subId,
        slug,
        questionId: meta.questionId,
        title: meta.title,
        difficulty: meta.difficulty,
        topics: meta.topics,
        language,
        runtime,
        runtimePercentile,
        memory,
        memoryPercentile,
        code
      }
    });

    if (response?.ok) {
      console.log("[LC Sync] Synced to GitHub:", response.lastSubmission?.filePath);
    } else {
      console.warn("[LC Sync] Upload status:", response?.lastSubmission?.uploadStatus);
    }
  } catch (err) {
    console.warn("[LC Sync] Message failed:", err?.message || err);
  }
});

function extractProblemSlug() {
  const match = window.location.pathname.match(/\/problems\/([^/]+)/);
  return match ? match[1] : "unknown-problem";
}

function extractSubmissionIdFromUrl() {
  const match = window.location.pathname.match(/\/submissions\/(\d+)/);
  return match ? match[1] : null;
}

async function fetchProblemMetadata(titleSlug) {
  try {
    const res = await fetch("https://leetcode.com/graphql", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query: `query questionMetadata($titleSlug: String!) {
          question(titleSlug: $titleSlug) {
            questionFrontendId
            title
            difficulty
            topicTags {
              name
            }
          }
        }`,
        variables: { titleSlug }
      })
    });

    if (res.ok) {
      const json = await res.json();
      const q = json?.data?.question;
      if (q) {
        return {
          questionId: q.questionFrontendId || "",
          title: q.title || formatSlugTitle(titleSlug),
          difficulty: ["Easy", "Medium", "Hard"].includes(q.difficulty)
            ? q.difficulty
            : "Easy",
          topics: Array.isArray(q.topicTags) ? q.topicTags.map((t) => t.name) : []
        };
      }
    }
  } catch (e) {}

  return {
    questionId: "",
    title: formatSlugTitle(titleSlug),
    difficulty: extractDifficultyFromDOM(),
    topics: []
  };
}

function formatSlugTitle(slug) {
  return slug
    .split("-")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function extractDifficultyFromDOM() {
  const elements = document.querySelectorAll("div, span");
  for (const el of elements) {
    const text = el.textContent.trim();
    if (text === "Easy" || text === "Medium" || text === "Hard") {
      return text;
    }
  }
  return "Easy";
}

function extractLanguageFromUI() {
  const langButton = document.querySelector('button[id^="headlessui-listbox-button"]');
  if (langButton && langButton.textContent.trim()) {
    return langButton.textContent.trim();
  }

  const supportedLanguages = [
    "C++",
    "Python3",
    "Python",
    "Java",
    "JavaScript",
    "TypeScript",
    "C",
    "C#",
    "Go",
    "Rust"
  ];

  const codeLabel = Array.from(document.querySelectorAll("div, span")).find((el) =>
    supportedLanguages.includes(el.textContent.trim())
  );

  return codeLabel ? codeLabel.textContent.trim() : "Unknown";
}

function extractCodeFromDOM() {
  const viewLines = document.querySelectorAll(".view-lines .view-line");
  if (viewLines.length > 0) {
    return Array.from(viewLines)
      .map((line) => line.innerText.replace(/\u00a0/g, " "))
      .join("\n");
  }

  const codeBlock = document.querySelector("pre code");
  return codeBlock ? codeBlock.innerText : "";
}