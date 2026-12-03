// 90Live frontend: talks to the backend and draws the page.

const competitionSelect = document.getElementById("competition");
const notice = document.getElementById("notice");
const matchesBox = document.getElementById("matches");
const tableBox = document.getElementById("table");
const highlightBox = document.getElementById("highlight-list");
const streamBox = document.getElementById("stream-list");
const player = document.getElementById("player");

const openAuthButton = document.getElementById("open-auth");
const logoutButton = document.getElementById("logout");
const userEmailText = document.getElementById("user-email");
const authDialog = document.getElementById("auth-dialog");
const authForm = document.getElementById("auth-form");
const authEmail = document.getElementById("auth-email");
const authPassword = document.getElementById("auth-password");
const authError = document.getElementById("auth-error");
const signupButton = document.getElementById("signup-button");
const authCancel = document.getElementById("auth-cancel");
const heroSignup = document.getElementById("hero-signup");

const newsBox = document.getElementById("news-list");
const postNewsButton = document.getElementById("post-news");
const newsDialog = document.getElementById("news-dialog");
const newsForm = document.getElementById("news-form");
const newsTitle = document.getElementById("news-title");
const newsText = document.getElementById("news-text");
const newsImage = document.getElementById("news-image");
const newsPreview = document.getElementById("news-preview");
const newsError = document.getElementById("news-error");
const newsSubmit = document.getElementById("news-submit");
const newsCancel = document.getElementById("news-cancel");
const lightbox = document.getElementById("lightbox");
const lightboxImage = document.getElementById("lightbox-image");

const latestBox = document.getElementById("latest-list");
const shortFrame = document.getElementById("short-frame");
const shortTitle = document.getElementById("short-title");
const shortControls = document.getElementById("short-controls");
const shortPrev = document.getElementById("short-prev");
const shortNext = document.getElementById("short-next");
const shortCount = document.getElementById("short-count");

let currentUser = null; // { email } when logged in, otherwise null
let favorites = [];
let hlsPlayer = null;

// ---------- Small helpers ----------
async function getJson(url, options) {
  const response = await fetch(url, options);
  let data = null;
  try {
    data = await response.json();
  } catch (error) {
    data = null;
  }
  if (!response.ok) {
    const message = (data && data.error) || "Request failed: " + response.status;
    const problem = new Error(message);
    problem.status = response.status;
    throw problem;
  }
  return data;
}

function postJson(url, body) {
  return getJson(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
}

// Builds an element. Using textContent keeps the page safe from injected code.
function make(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function showMessage(box, text) {
  box.replaceChildren(make("p", "muted", text));
}

function formatDate(isoText) {
  return new Date(isoText).toLocaleString([], {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function isSafeUrl(text) {
  try {
    const url = new URL(text);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch (error) {
    return false;
  }
}

// ---------- Account ----------
function updateAccountArea() {
  heroSignup.hidden = Boolean(currentUser);
  postNewsButton.hidden = !(currentUser && currentUser.isAdmin);
  if (currentUser) {
    userEmailText.textContent = currentUser.email;
    userEmailText.hidden = false;
    logoutButton.hidden = false;
    openAuthButton.hidden = true;
  } else {
    userEmailText.hidden = true;
    logoutButton.hidden = true;
    openAuthButton.hidden = false;
  }
}

function openAuthDialog() {
  authError.hidden = true;
  authForm.reset();
  authDialog.showModal();
  authEmail.focus();
}

async function submitAuth(kind) {
  authError.hidden = true;
  if (!authForm.reportValidity()) return;

  try {
    const result = await postJson("/api/" + kind, {
      email: authEmail.value,
      password: authPassword.value
    });
    currentUser = result.user;
    authDialog.close();
    updateAccountArea();
    favorites = await getJson("/api/favorites");
    loadLeague();
    loadStreams();
    loadNews();
  } catch (error) {
    authError.textContent = error.message;
    authError.hidden = false;
  }
}

async function logout() {
  try {
    await postJson("/api/logout", {});
  } catch (error) {
    // even if this fails, show the logged-out screen
  }
  currentUser = null;
  favorites = [];
  updateAccountArea();
  loadLeague();
  loadStreams();
  loadNews();
}

openAuthButton.addEventListener("click", openAuthDialog);
heroSignup.addEventListener("click", openAuthDialog);
logoutButton.addEventListener("click", logout);
authCancel.addEventListener("click", () => authDialog.close());
authForm.addEventListener("submit", (event) => {
  event.preventDefault();
  submitAuth("login");
});
signupButton.addEventListener("click", () => submitAuth("register"));

// ---------- Scores ----------
function renderMatches(matches) {
  if (!matches.length) {
    showMessage(matchesBox, "No matches in the next few days.");
    return;
  }

  const rows = matches.map((match) => {
    const row = make("div", "match");
    row.appendChild(make("span", "home", match.home));

    const hasScore = match.homeScore !== null && match.awayScore !== null;
    const scoreText = hasScore ? match.homeScore + " - " + match.awayScore : "vs";
    row.appendChild(make("span", "score", scoreText));

    row.appendChild(make("span", "away", match.away));

    let whenText = formatDate(match.date);
    if (match.status === "IN_PLAY" || match.status === "PAUSED") {
      whenText = "Live now";
      row.classList.add("is-live");
    }
    row.appendChild(make("span", "when", whenText));
    return row;
  });

  matchesBox.replaceChildren(...rows);
}

// ---------- Table ----------
function renderTable(rows) {
  if (!rows.length) {
    showMessage(tableBox, "No table available for this league.");
    return;
  }

  const table = make("table");
  const head = make("tr");
  ["#", "Team", "P", "W", "D", "L", "GD", "Pts"].forEach((label) => {
    head.appendChild(make("th", "", label));
  });
  table.appendChild(head);

  rows.forEach((row) => {
    const tr = make("tr");
    if (row.position <= 4) tr.className = "top";
    tr.appendChild(make("td", "", String(row.position)));

    const teamCell = make("td", "team");
    if (favorites.includes(row.team)) teamCell.appendChild(make("span", "dot", "●"));
    teamCell.appendChild(document.createTextNode(row.team));
    teamCell.title = "Tap to follow or unfollow";
    teamCell.addEventListener("click", () => toggleFavorite(row.team));
    tr.appendChild(teamCell);

    tr.appendChild(make("td", "", String(row.played)));
    tr.appendChild(make("td", "", String(row.won)));
    tr.appendChild(make("td", "", String(row.drawn)));
    tr.appendChild(make("td", "", String(row.lost)));
    tr.appendChild(make("td", "", String(row.goalDifference)));
    tr.appendChild(make("td", "points", String(row.points)));
    table.appendChild(tr);
  });

  tableBox.replaceChildren(table);
}

async function toggleFavorite(team) {
  if (!currentUser) {
    openAuthDialog();
    return;
  }

  try {
    if (favorites.includes(team)) {
      favorites = await getJson("/api/favorites/" + encodeURIComponent(team), {
        method: "DELETE"
      });
    } else {
      favorites = await postJson("/api/favorites", { team });
    }
    loadLeague();
  } catch (error) {
    if (error.status === 401) {
      currentUser = null;
      favorites = [];
      updateAccountArea();
      openAuthDialog();
      return;
    }
    notice.textContent = "Could not save your followed teams.";
    notice.hidden = false;
  }
}

async function loadLeague() {
  const code = competitionSelect.value;
  try {
    const [matchData, tableData] = await Promise.all([
      getJson("/api/matches?competition=" + code),
      getJson("/api/standings?competition=" + code)
    ]);

    renderMatches(matchData.matches);
    renderTable(tableData.table);

    if (matchData.source === "sample" || tableData.source === "sample") {
      notice.textContent =
        "Showing sample data. " + (matchData.note || tableData.note || "") +
        " Add your free API key to see real scores (see README.md).";
      notice.hidden = false;
    } else {
      notice.hidden = true;
    }
  } catch (error) {
    showMessage(matchesBox, "Could not load scores. Is the server running?");
    showMessage(tableBox, "Could not load the table.");
  }
}

// ---------- Highlights ----------
function renderHighlights(list) {
  if (!list.length) {
    showMessage(
      highlightBox,
      "No highlights yet. Add official YouTube video IDs to data/highlights.json."
    );
    return;
  }

  const cards = [];
  list.forEach((item) => {
    if (!/^[\w-]{11}$/.test(item.videoId || "")) return;
    const card = make("div", "card");
    const wrap = make("div", "video-wrap");
    const frame = document.createElement("iframe");
    frame.src = "https://www.youtube-nocookie.com/embed/" + item.videoId;
    frame.title = item.title || "Highlights";
    frame.allow = "encrypted-media; picture-in-picture";
    frame.allowFullscreen = true;
    frame.loading = "lazy";
    wrap.appendChild(frame);
    card.appendChild(wrap);
    card.appendChild(make("h3", "", item.title || "Highlights"));
    cards.push(card);
  });

  if (!cards.length) {
    showMessage(highlightBox, "Highlights file has no valid video IDs.");
    return;
  }
  highlightBox.replaceChildren(...cards);
}

// ---------- Live streams (only ones you have permission for) ----------
function playStream(stream) {
  if (!isSafeUrl(stream.url)) return;

  if (hlsPlayer) {
    hlsPlayer.destroy();
    hlsPlayer = null;
  }

  player.hidden = false;

  const isHls = stream.url.toLowerCase().includes(".m3u8");
  if (isHls && window.Hls && Hls.isSupported()) {
    hlsPlayer = new Hls();
    hlsPlayer.loadSource(stream.url);
    hlsPlayer.attachMedia(player);
  } else {
    player.src = stream.url;
  }
  player.play().catch(() => {});
  player.scrollIntoView({ behavior: "smooth", block: "center" });
}

function renderStreams(list) {
  if (!list.length) {
    showMessage(
      streamBox,
      "No live streams right now. Add streams you have permission to show in data/streams.json."
    );
    return;
  }

  const rows = list
    .filter((stream) => isSafeUrl(stream.url))
    .map((stream) => {
      const row = make("div", "stream");
      const info = make("div");
      info.appendChild(make("span", "", stream.title || "Stream"));
      if (stream.note) info.appendChild(make("small", "", stream.note));
      row.appendChild(info);

      const button = make("button", "", "Watch");
      button.addEventListener("click", () => playStream(stream));
      row.appendChild(button);
      return row;
    });

  if (!rows.length) {
    showMessage(streamBox, "Streams file has no valid links.");
    return;
  }
  streamBox.replaceChildren(...rows);
}

// Stops and hides the video player (used when someone logs out)
function stopPlayer() {
  if (hlsPlayer) {
    hlsPlayer.destroy();
    hlsPlayer = null;
  }
  player.pause();
  player.removeAttribute("src");
  player.load();
  player.hidden = true;
}

// Live streams are for signed-up users only. The server also checks this.
async function loadStreams() {
  if (!currentUser) {
    stopPlayer();
    const box = make("div", "locked");
    box.appendChild(make("p", "muted", "Live streams are for members only. It is free."));
    const button = make("button", "", "Sign up to watch");
    button.addEventListener("click", openAuthDialog);
    box.appendChild(button);
    streamBox.replaceChildren(box);
    return;
  }

  try {
    renderStreams(await getJson("/api/streams"));
  } catch (error) {
    if (error.status === 401) {
      currentUser = null;
      updateAccountArea();
      loadStreams();
      return;
    }
    showMessage(streamBox, "Could not load streams.");
  }
}

// ---------- Background video and music ----------
const hero = document.getElementById("hero");
const heroVideo = document.getElementById("hero-video");
const heroTitle = document.getElementById("hero-title");
const musicBar = document.getElementById("music-bar");
const musicToggle = document.getElementById("music-toggle");
const musicNext = document.getElementById("music-next");
const musicTitle = document.getElementById("music-title");
const musicVolume = document.getElementById("music-volume");

const audio = new Audio();
audio.volume = Number(musicVolume.value);
let tracks = [];
let trackIndex = 0;
let musicPausedByUser = false;

try {
  musicPausedByUser = localStorage.getItem("musicPaused") === "1";
} catch (error) {
  musicPausedByUser = false;
}

function rememberMusicPaused(value) {
  musicPausedByUser = value;
  try {
    localStorage.setItem("musicPaused", value ? "1" : "0");
  } catch (error) {
    // storage not available, that is fine
  }
}

function updateMusicButton() {
  musicToggle.textContent = audio.paused ? "Play" : "Pause";
}

function loadTrack(index) {
  trackIndex = (index + tracks.length) % tracks.length;
  audio.src = tracks[trackIndex].url;
  musicTitle.textContent = tracks[trackIndex].title;
}

function playMusic() {
  return audio.play().then(updateMusicButton).catch(updateMusicButton);
}

// Browsers block sound until the visitor clicks or taps something.
// So the music starts on the first click or key press on the page.
function startOnFirstInteraction(event) {
  if (musicBar.contains(event.target)) return;
  document.removeEventListener("pointerdown", startOnFirstInteraction);
  document.removeEventListener("keydown", startOnFirstInteraction);
  if (!musicPausedByUser && audio.paused) playMusic();
}

function setupMusic(list) {
  if (!list.length) return;
  tracks = list;
  loadTrack(0);
  musicBar.hidden = false;
  updateMusicButton();

  musicToggle.addEventListener("click", () => {
    if (audio.paused) {
      rememberMusicPaused(false);
      playMusic();
    } else {
      rememberMusicPaused(true);
      audio.pause();
      updateMusicButton();
    }
  });

  musicNext.addEventListener("click", () => {
    loadTrack(trackIndex + 1);
    rememberMusicPaused(false);
    playMusic();
  });

  musicVolume.addEventListener("input", () => {
    audio.volume = Number(musicVolume.value);
  });

  audio.addEventListener("ended", () => {
    loadTrack(trackIndex + 1);
    playMusic();
  });

  document.addEventListener("pointerdown", startOnFirstInteraction);
  document.addEventListener("keydown", startOnFirstInteraction);
}

let videolist = [];
let videoIndex = 0;

  function setupVideo(list) {
if(!list || !list.length) return;
videolist = list;
playVideo(0);
  }

    function playVideo(index) {
      videoIndex = index;
      heroVideo.src = videolist[videoIndex].url;
      heroTitle.textContent = videolist[videoIndex].title || "";
      heroVideo.hidden = false;
      heroVideo.play().catch(() => {});
    }

    heroVideo.addEventListener("ended", () => {
      let next = videoIndex + 1;
      if (next >= videolist.length) next = 0;
      playVideo(next);
    });



async function loadMedia() {
  try {
    const media = await getJson("/api/media");
    setupVideo(media.backgroundVideos);
    setupMusic(media.music || []);
  } catch (error) {
    // no background media, the site still works
  }
}

// ---------- News ----------
function formatNewsDate(isoText) {
  return new Date(isoText).toLocaleDateString([], {
    day: "numeric",
    month: "short",
    year: "numeric"
  });
}

function openLightbox(url, title) {
  lightboxImage.src = url;
  lightboxImage.alt = title;
  lightbox.showModal();
}

lightbox.addEventListener("click", () => lightbox.close());

async function deleteNews(item) {
  if (!confirm('Delete "' + item.title + '"? This cannot be undone.')) return;
  try {
    await getJson("/api/admin/news/" + encodeURIComponent(item.id), { method: "DELETE" });
    loadNews();
  } catch (error) {
    alert(error.message);
  }
}

function renderNews(list) {
  if (!list.length) {
    const isAdmin = currentUser && currentUser.isAdmin;
    showMessage(
      newsBox,
      isAdmin ? "No news yet. Click Post news to add your first story." : "No news yet. Check back soon."
    );
    return;
  }

  const cards = list.map((item) => {
    const card = make("article", "news-card");

    if (item.imageUrl) {
      const image = document.createElement("img");
      image.className = "news-image";
      image.src = item.imageUrl;
      image.alt = item.title;
      image.loading = "lazy";
      image.title = "Click to see the full poster";
      image.addEventListener("click", () => openLightbox(item.imageUrl, item.title));
      card.appendChild(image);
    }

    const body = make("div", "news-body");
    body.appendChild(make("span", "news-date", formatNewsDate(item.createdAt)));
    body.appendChild(make("h3", "", item.title));
    if (item.body) body.appendChild(make("p", "news-text", item.body));

    if (currentUser && currentUser.isAdmin) {
      const remove = make("button", "news-delete", "Delete");
      remove.addEventListener("click", () => deleteNews(item));
      body.appendChild(remove);
    }

    card.appendChild(body);
    return card;
  });

  newsBox.replaceChildren(...cards);
}

async function loadNews() {
  try {
    const list = await getJson("/api/news");
    renderNews(list);
    renderLatest(list);
  } catch (error) {
    showMessage(newsBox, "Could not load news.");
    showMessage(latestBox, "Could not load news.");
  }
}

// The small "Latest news and posts" box on the front page (newest 5)
function renderLatest(list) {
  if (!list.length) {
    showMessage(latestBox, "No news yet. Check back soon.");
    return;
  }

  const items = list.slice(0, 5).map((item) => {
    const row = make("div", item.imageUrl ? "latest-item" : "latest-item no-image");

    if (item.imageUrl) {
      const thumb = document.createElement("img");
      thumb.className = "latest-thumb";
      thumb.src = item.imageUrl;
      thumb.alt = "";
      thumb.loading = "lazy";
      row.appendChild(thumb);
    }

    const text = make("div");
    text.appendChild(make("p", "", formatNewsDate(item.createdAt)));
    text.appendChild(make("h3", "", item.title));
    if (item.body) text.appendChild(make("p", "latest-snippet", item.body));
    row.appendChild(text);

    // Poster: open it full size. Text-only story: jump to the News section.
    row.addEventListener("click", () => {
      if (item.imageUrl) {
        openLightbox(item.imageUrl, item.title);
      } else {
        document.getElementById("news").scrollIntoView({ behavior: "smooth" });
      }
    });
    return row;
  });

  latestBox.replaceChildren(...items);
}

// ---------- Shorts (celebration videos) ----------
let shorts = [];
let shortIndex = 0;

function showShort(index) {
  if (!shorts.length) {
    showMessage(shortFrame, "No shorts yet. Add celebration videos to data/shorts.json.");
    shortTitle.textContent = "";
    shortControls.hidden = true;
    return;
  }

  shortIndex = (index + shorts.length) % shorts.length;
  const item = shorts[shortIndex];

  let media;
  if (item.videoId) {
    media = document.createElement("iframe");
    media.src = "https://www.youtube-nocookie.com/embed/" + item.videoId + "?rel=0&playsinline=1";
    media.allow = "encrypted-media; picture-in-picture; fullscreen";
    media.allowFullscreen = true;
    media.title = item.title;
  } else {
    media = document.createElement("video");
    media.src = item.url;
    media.controls = true;
    media.loop = true;
    media.playsInline = true;
    media.preload = "metadata";
  }

  shortFrame.replaceChildren(media);
  shortTitle.textContent = item.title;
  shortCount.textContent = shortIndex + 1 + " / " + shorts.length;
  shortControls.hidden = shorts.length < 2;
}

async function loadShorts() {
  try {
    shorts = await getJson("/api/shorts");
  } catch (error) {
    shorts = [];
  }
  showShort(0);
}

shortPrev.addEventListener("click", () => showShort(shortIndex - 1));
shortNext.addEventListener("click", () => showShort(shortIndex + 1));

// ----- Posting news (admin only) -----
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

function showNewsError(text) {
  newsError.textContent = text;
  newsError.hidden = false;
}

function openNewsDialog() {
  newsForm.reset();
  newsPreview.hidden = true;
  newsError.hidden = true;
  newsDialog.showModal();
  newsTitle.focus();
}

newsImage.addEventListener("change", () => {
  const file = newsImage.files[0];
  newsError.hidden = true;
  if (!file) {
    newsPreview.hidden = true;
    return;
  }
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    showNewsError("Please choose a JPG, PNG, WebP or GIF image.");
    newsImage.value = "";
    newsPreview.hidden = true;
    return;
  }
  if (file.size > MAX_IMAGE_BYTES) {
    showNewsError("That image is too big. The limit is 3 MB.");
    newsImage.value = "";
    newsPreview.hidden = true;
    return;
  }
  newsPreview.src = URL.createObjectURL(file);
  newsPreview.hidden = false;
});

async function uploadImage(file) {
  const response = await fetch("/api/admin/image", {
    method: "POST",
    headers: { "Content-Type": file.type },
    body: file
  });
  let data = null;
  try {
    data = await response.json();
  } catch (error) {
    data = null;
  }
  if (!response.ok) throw new Error((data && data.error) || "Image upload failed.");
  return data.imageId;
}

newsForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  newsError.hidden = true;
  newsSubmit.disabled = true;
  newsSubmit.textContent = "Posting...";

  try {
    const file = newsImage.files[0];
    const imageId = file ? await uploadImage(file) : null;
    await postJson("/api/admin/news", {
      title: newsTitle.value,
      body: newsText.value,
      imageId
    });
    newsDialog.close();
    loadNews();
  } catch (error) {
    showNewsError(error.message);
  } finally {
    newsSubmit.disabled = false;
    newsSubmit.textContent = "Post";
  }
});

postNewsButton.addEventListener("click", openNewsDialog);
newsCancel.addEventListener("click", () => newsDialog.close());

// ---------- Start ----------
async function start() {
  try {
    const competitions = await getJson("/api/competitions");
    competitions.forEach((c) => {
      const option = document.createElement("option");
      option.value = c.code;
      option.textContent = c.name;
      competitionSelect.appendChild(option);
    });
  } catch (error) {
    showMessage(matchesBox, "Could not reach the server. Run: npm start");
    return;
  }

  // Are we already logged in from an earlier visit?
  try {
    const me = await getJson("/api/me");
    currentUser = me.user;
  } catch (error) {
    currentUser = null;
  }
  updateAccountArea();

  try {
    favorites = currentUser ? await getJson("/api/favorites") : [];
  } catch (error) {
    favorites = [];
  }

  competitionSelect.addEventListener("change", loadLeague);
  loadLeague();

  getJson("/api/highlights").then(renderHighlights).catch(() => {
    showMessage(highlightBox, "Could not load highlights.");
  });
  loadStreams();
  loadMedia();
  loadNews();
  loadShorts();
}

start();
