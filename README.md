# LeetCode to GitHub — Phase 1 (Difficulty-wise)

Phase 1 is a Manifest V3 Chrome/Edge extension starter with a popup and local settings storage.

## Selected behavior
- Upload only Accepted submissions (implementation planned for later phases).
- Organize solutions by difficulty.
- No date-wise folders.
- No GitHub token is requested or stored in Phase 1.

## Planned repository structure
```text
day-to-day/
├── Easy/
│   ├── Two-Sum.py
│   └── Valid-Anagram.java
├── Medium/
│   └── Add-Two-Numbers.py
├── Hard/
│   └── Median-of-Two-Sorted-Arrays.java
└── README.md
```

## Install in Chrome
1. Extract this ZIP.
2. Open `chrome://extensions`.
3. Enable **Developer mode**.
4. Click **Load unpacked**.
5. Select the extracted folder containing `manifest.json`.
6. Pin the extension, open it, enter your GitHub username, repository name, and branch, then click **Save settings**.

## Install in Microsoft Edge
1. Open `edge://extensions`.
2. Enable **Developer mode**.
3. Click **Load unpacked** and select the extracted folder.

## Phases
- Phase 1: extension shell and settings popup — included.
- Phase 2: detect Accepted LeetCode submissions and extract source code.
- Phase 3: GitHub authentication and upload into the matching difficulty folder.
- Phase 4: upload history, duplicate protection, retries, and dashboard.

## Security
Do not put a GitHub token in source files or commit it to the repository. Phase 1 does not connect to GitHub or upload code. Later phases should use a narrowly scoped token with access only to the selected repository.
