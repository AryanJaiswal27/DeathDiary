const TOKEN_KEY = "death_diary_gh_token";
const cfg = window.DEATH_DIARY_CONFIG || {};
const isConfigured =
  cfg.GITHUB_OWNER &&
  cfg.GITHUB_REPO &&
  !cfg.GITHUB_OWNER.includes("YOUR_GITHUB_USERNAME");

const setupBanner = document.getElementById("setupBanner");
const composerCard = document.getElementById("composerCard");
const authBtn = document.getElementById("authBtn");
const loginDialog = document.getElementById("loginDialog");
const loginForm = document.getElementById("loginForm");
const loginToken = document.getElementById("loginToken");
const loginError = document.getElementById("loginError");
const closeLoginBtn = document.getElementById("closeLoginBtn");

const entryTitle = document.getElementById("entryTitle");
const entryBody = document.getElementById("entryBody");
const wordCount = document.getElementById("wordCount");
const todayLabel = document.getElementById("todayLabel");
const saveBtn = document.getElementById("saveBtn");
const cancelEditBtn = document.getElementById("cancelEditBtn");
const searchInput = document.getElementById("searchInput");
const filterTag = document.getElementById("filterTag");
const entriesList = document.getElementById("entriesList");
const tagChips = Array.from(document.querySelectorAll(".tag-chip"));

let selectedTag = "Life";
let editingId = null;
let entries = [];
let ownerToken = localStorage.getItem(TOKEN_KEY) || "";

todayLabel.textContent = new Date().toLocaleDateString(undefined, {
  weekday: "short",
  month: "short",
  day: "numeric",
  year: "numeric"
});

if (!isConfigured) {
  setupBanner.classList.remove("hidden");
  authBtn.classList.add("hidden");
}

function updateWordCount() {
  const words = entryBody.value.trim().split(/\s+/).filter(Boolean).length;
  wordCount.textContent = `${words} ${words === 1 ? "word" : "words"}`;
}

function setActiveTag(tag) {
  selectedTag = tag;
  tagChips.forEach((chip) => {
    chip.classList.toggle("active", chip.dataset.tag === tag);
  });
}

function resetComposer() {
  editingId = null;
  entryTitle.value = "";
  entryBody.value = "";
  setActiveTag("Life");
  saveBtn.textContent = "Publish";
  cancelEditBtn.classList.add("hidden");
  updateWordCount();
}

function updateAuthUI() {
  if (!isConfigured) return;
  if (ownerToken) {
    authBtn.textContent = "Sign Out";
    composerCard.classList.remove("hidden");
  } else {
    authBtn.textContent = "Owner Sign In";
    composerCard.classList.add("hidden");
  }
  renderEntries();
}

function encodeBase64Utf8(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = "";
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary);
}

async function fetchEntries() {
  try {
    const res = await fetch(`./entries.json?t=${Date.now()}`);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data)) entries = data;
    }
  } catch {
    entries = [];
  }
  renderEntries();
}

async function commitEntriesToGitHub(updatedEntries, message) {
  const apiUrl = `https://api.github.com/repos/${cfg.GITHUB_OWNER}/${cfg.GITHUB_REPO}/contents/entries.json`;
  const headers = {
    Authorization: `Bearer ${ownerToken}`,
    Accept: "application/vnd.github+json",
    "Content-Type": "application/json"
  };

  let sha = null;
  const getRes = await fetch(`${apiUrl}?ref=${cfg.GITHUB_BRANCH || "main"}`, { headers });
  if (getRes.ok) {
    const fileData = await getRes.json();
    sha = fileData.sha;
  }

  const body = {
    message,
    content: encodeBase64Utf8(JSON.stringify(updatedEntries, null, 2) + "\n"),
    branch: cfg.GITHUB_BRANCH || "main"
  };
  if (sha) body.sha = sha;

  const putRes = await fetch(apiUrl, {
    method: "PUT",
    headers,
    body: JSON.stringify(body)
  });

  if (!putRes.ok) {
    throw new Error("GitHub commit failed. Check your token and repo permissions.");
  }
}

async function saveEntry() {
  if (!ownerToken || !isConfigured) return;
  const body = entryBody.value.trim();
  if (!body) {
    entryBody.focus();
    return;
  }
  const title = entryTitle.value.trim();
  const now = Date.now();
  saveBtn.disabled = true;

  const updated = editingId
    ? entries.map((item) =>
        item.id === editingId
          ? { ...item, title, body, tag: selectedTag, updatedAt: now }
          : item
      )
    : [
        {
          id: crypto.randomUUID ? crypto.randomUUID() : String(now),
          title,
          body,
          tag: selectedTag,
          createdAt: now,
          updatedAt: now
        },
        ...entries
      ];

  try {
    await commitEntriesToGitHub(updated, editingId ? "Update diary entry" : "Add diary entry");
    entries = updated;
    resetComposer();
    renderEntries();
  } catch (err) {
    alert(err.message);
  } finally {
    saveBtn.disabled = false;
  }
}

function startEdit(id) {
  const target = entries.find((e) => e.id === id);
  if (!target) return;
  editingId = id;
  entryTitle.value = target.title || "";
  entryBody.value = target.body;
  setActiveTag(target.tag || "Life");
  saveBtn.textContent = "Update";
  cancelEditBtn.classList.remove("hidden");
  updateWordCount();
  entryBody.focus();
}

async function deleteEntry(id) {
  if (!ownerToken || !isConfigured) return;
  const updated = entries.filter((e) => e.id !== id);
  try {
    await commitEntriesToGitHub(updated, "Delete diary entry");
    entries = updated;
    if (editingId === id) resetComposer();
    renderEntries();
  } catch (err) {
    alert(err.message);
  }
}

function renderEntries() {
  const q = searchInput.value.trim().toLowerCase();
  const tag = filterTag.value;

  const filtered = entries.filter((item) => {
    const tagMatch = tag === "ALL" || item.tag === tag;
    const textMatch =
      !q ||
      (item.title && item.title.toLowerCase().includes(q)) ||
      item.body.toLowerCase().includes(q);
    return tagMatch && textMatch;
  });

  if (filtered.length === 0) {
    entriesList.innerHTML = `<div class="empty-state">No entries yet.</div>`;
    return;
  }

  entriesList.innerHTML = "";
  filtered.forEach((item) => {
    const card = document.createElement("article");
    card.className = "entry-card";

    const meta = document.createElement("div");
    meta.className = "entry-meta";

    const tagEl = document.createElement("span");
    tagEl.className = "entry-tag";
    tagEl.textContent = item.tag || "Life";

    const dateEl = document.createElement("span");
    dateEl.className = "entry-date";
    dateEl.textContent = new Date(item.createdAt).toLocaleString();

    meta.append(tagEl, dateEl);
    card.appendChild(meta);

    if (item.title) {
      const titleEl = document.createElement("h2");
      titleEl.className = "entry-title";
      titleEl.textContent = item.title;
      card.appendChild(titleEl);
    }

    const bodyEl = document.createElement("p");
    bodyEl.className = "entry-body";
    bodyEl.textContent = item.body;
    card.appendChild(bodyEl);

    if (ownerToken) {
      const actions = document.createElement("div");
      actions.className = "entry-actions";

      const editBtn = document.createElement("button");
      editBtn.className = "btn btn-ghost btn-xs";
      editBtn.type = "button";
      editBtn.textContent = "Edit";
      editBtn.addEventListener("click", () => startEdit(item.id));

      const delBtn = document.createElement("button");
      delBtn.className = "btn btn-ghost btn-xs";
      delBtn.type = "button";
      delBtn.textContent = "Delete";
      delBtn.addEventListener("click", () => deleteEntry(item.id));

      actions.append(editBtn, delBtn);
      card.appendChild(actions);
    }

    entriesList.appendChild(card);
  });
}

tagChips.forEach((chip) => {
  chip.addEventListener("click", () => setActiveTag(chip.dataset.tag));
});

entryBody.addEventListener("input", updateWordCount);
saveBtn.addEventListener("click", saveEntry);
cancelEditBtn.addEventListener("click", resetComposer);
searchInput.addEventListener("input", renderEntries);
filterTag.addEventListener("change", renderEntries);

authBtn.addEventListener("click", () => {
  if (!isConfigured) return;
  if (ownerToken) {
    ownerToken = "";
    localStorage.removeItem(TOKEN_KEY);
    resetComposer();
    updateAuthUI();
  } else {
    loginError.classList.add("hidden");
    loginDialog.showModal();
  }
});

closeLoginBtn.addEventListener("click", () => loginDialog.close());

loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const token = loginToken.value.trim();
  if (!token) return;

  loginError.classList.add("hidden");
  const res = await fetch(
    `https://api.github.com/repos/${cfg.GITHUB_OWNER}/${cfg.GITHUB_REPO}`,
    { headers: { Authorization: `Bearer ${token}` } }
  );

  if (!res.ok) {
    loginError.textContent = "Invalid token or missing repo access.";
    loginError.classList.remove("hidden");
    return;
  }

  ownerToken = token;
  localStorage.setItem(TOKEN_KEY, token);
  loginToken.value = "";
  loginDialog.close();
  updateAuthUI();
});

updateAuthUI();
fetchEntries();
