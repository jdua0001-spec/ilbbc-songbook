
/*
 * ILBBC Hymns App — Main JavaScript
 *
 * SECTION GUIDE
 * 01. Configuration and Supabase connection
 * 02. Sample hymn data and application state
 * 03. Offline cache and pending-change queue
 * 04. Editor authentication and permissions
 * 05. Shared Supabase storage and preferences
 * 06. Chord transposition and ChordPro parsing
 * 07. Chord shapes, tones, and diagrams
 * 08. Chord information modal
 * 09. Hymn list, stage, and editor rendering
 * 10. Personal hymn lists
 * 11. Slideshow and presentation controls
 * 12. Desktop sidebar controls
 * 13. Mobile navigation drawer
 * 14. Page event wiring and theme controls
 * 15. App installation prompt
 * 16. Application startup and service-worker registration
 *
 * This file is intentionally kept as one script to preserve the current
 * initialization order and behavior. The section labels are organizational.
 */
(function () {
  "use strict";

  var THEME_KEY = "songbook:theme";
  var FONT_KEY = "songbook:fontsize";
  var CHORDS_KEY = "songbook:showchords";
  var SIDE_KEY = "songbook:sidebar";
  var LISTS_KEY = "songbook:lists";
  var CACHE_KEY = "songbook:cache";
  var PENDING_KEY = "songbook:pending";

  // 01. SUPABASE CONNECTION
  // Fill these in with the Project URL and anon/publishable key from
  // Project Settings -> API in your Supabase dashboard.
  var SUPABASE_URL = "https://charuvsquvesihbsgnfg.supabase.co";
  var SUPABASE_KEY = "sb_publishable_uflrGZ6mawrQch-w4dGgRA_oPKfn-PT";

  var db = null;
  try {
    if (window.supabase && SUPABASE_URL && SUPABASE_KEY) {
      db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
    }
  } catch (e) { db = null; }

  // 02. SAMPLE HYMN DATA AND APPLICATION STATE
  var SAMPLE_SONGS = [
    {
      id: "sample-amazing-grace",
      title: "Amazing Grace",
      artist: "Traditional",
      key: "G",
      capo: "",
      body:
"# Verse 1\n" +
"[G]Amazing grace, how [C]sweet the [G]sound\n" +
"That [G]saved a [D]wretch like [D]me\n" +
"[G]I once was [C]lost but [G]now am [Em]found\n" +
"[G]Was [D]blind but [G]now I [G]see\n" +
"\n" +
"# Verse 2\n" +
"[G]'Twas grace that [C]taught my [G]heart to fear\n" +
"[G]And grace my [D]fears re[D]lieved\n" +
"[G]How precious [C]did that [G]grace ap[Em]pear\n" +
"[G]The hour I [D]first be[G]lieved\n" +
"\n" +
"# Verse 3\n" +
"[G]Through many [C]dangers, [G]toils and snares\n" +
"[G]I have al[D]ready [D]come\n" +
"[G]'Tis grace hath [C]brought me [G]safe thus [Em]far\n" +
"[G]And grace will [D]lead me [G]home"
    },
    {
      id: "sample-scarborough-fair",
      title: "Scarborough Fair",
      artist: "Traditional",
      key: "Dm",
      capo: "",
      body:
"# Verse 1\n" +
"Are you [Dm]going to [C]Scarborough [Dm]Fair\n" +
"[C]Parsley, [D]sage, rose[Dm]mary and thyme\n" +
"[Dm]Remember [C]me to [Dm]one who lives there\n" +
"[C]She once [D]was a true [Dm]love of mine\n" +
"\n" +
"# Verse 2\n" +
"Tell her to [Dm]make me a [C]cambric [Dm]shirt\n" +
"[C]Parsley, [D]sage, rose[Dm]mary and thyme\n" +
"[Dm]Without no [C]seam nor [Dm]needlework\n" +
"[C]Then she'll [D]be a true [Dm]love of mine"
    }
  ];

  var state = {
    songs: [],
    activeId: null,
    mode: "view", // view | edit
    transpose: 0,
    fontSize: 16,
    showChords: true,
    sideHidden: false,
    session: null,
    isEditor: false,
    sidebarTab: "songs",
    lists: [],
    activeListId: null,
    confirmDeleteListId: null,
    listModalSongId: null,
    editingDraft: null,
    confirmDeleteId: null,
    loading: true,
    loadError: null,
    offline: !navigator.onLine,
    pendingCount: 0
  };

  // 03. OFFLINE CACHE AND PENDING-CHANGE QUEUE

  function loadCachedSongs() {
    try {
      var raw = window.localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : null;
    } catch (e) { return null; }
  }

  function saveCachedSongs(songs) {
    try { window.localStorage.setItem(CACHE_KEY, JSON.stringify(songs)); } catch (e) {}
  }

  function loadPendingQueue() {
    try {
      var raw = window.localStorage.getItem(PENDING_KEY);
      var parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) { return []; }
  }

  function savePendingQueue(queue) {
    try { window.localStorage.setItem(PENDING_KEY, JSON.stringify(queue)); } catch (e) {}
    state.pendingCount = queue.length;
  }

  function queueChange(change) {
    var queue = loadPendingQueue();
    if (change.type === "delete") {
      queue = queue.filter(function (q) { return !(q.type === "upsert" && q.song.id === change.id); });
    } else {
      queue = queue.filter(function (q) { return !(q.type === "upsert" && q.song.id === change.song.id); });
    }
    queue.push(change);
    savePendingQueue(queue);
    renderSyncStatus();
  }

  function flushPendingQueue() {
    if (!db || !canEdit()) return;
    var queue = loadPendingQueue();
    if (queue.length === 0) return;
    var remaining = queue.slice();

    function processNext() {
      if (remaining.length === 0) { savePendingQueue([]); renderSyncStatus(); return; }
      var change = remaining[0];
      var op = change.type === "delete"
        ? db.from("songs").delete().eq("id", change.id)
        : db.from("songs").upsert(change.song, { onConflict: "id" });
      op.then(function (res) {
        if (res && res.error) throw res.error;
        remaining.shift();
        savePendingQueue(remaining);
        renderSyncStatus();
        processNext();
      }).catch(function () {
        // still offline or the server rejected it — stop here and
        // leave the rest queued for the next successful connection.
        savePendingQueue(remaining);
        renderSyncStatus();
      });
    }
    processNext();
  }

  function renderSyncStatus() {
    var el2 = document.getElementById("syncStatus");
    if (!el2) return;
    var queue = loadPendingQueue();
    state.pendingCount = queue.length;
    if (state.offline) {
      el2.textContent = queue.length > 0
        ? "Offline \u2014 " + queue.length + " change" + (queue.length === 1 ? "" : "s") + " will sync"
        : "Offline \u2014 showing last synced copy";
      el2.style.display = "block";
    } else if (queue.length > 0) {
      el2.textContent = canEdit()
        ? "Syncing " + queue.length + " change" + (queue.length === 1 ? "" : "s") + "\u2026"
        : queue.length + " change" + (queue.length === 1 ? "" : "s") + " waiting \u2014 sign in as an editor to sync";
      el2.style.display = "block";
    } else {
      el2.style.display = "none";
    }
  }

  window.addEventListener("online", function () {
    state.offline = false;
    renderSyncStatus();
    flushPendingQueue();
    fetchAndSetSongs();
  });
  window.addEventListener("offline", function () {
    state.offline = true;
    renderSyncStatus();
  });

  // 04. EDITOR AUTHENTICATION AND PERMISSIONS
  // The buttons below are only a convenience. The real protection is in
  // Supabase: its policies only accept writes from signed-in editors.

  var EDITOR_KEY = "songbook:editor";

  function canEdit() { return !!state.isEditor; }

  function cachedEditorFlag(email) {
    try { return window.localStorage.getItem(EDITOR_KEY) === (email || "").toLowerCase(); } catch (e) { return false; }
  }

  function setCachedEditorFlag(email) {
    try {
      if (email) window.localStorage.setItem(EDITOR_KEY, email.toLowerCase());
      else window.localStorage.removeItem(EDITOR_KEY);
    } catch (e) {}
  }

  function applyEditorState(isEditor) {
    var changed = state.isEditor !== isEditor;
    state.isEditor = isEditor;
    if (!isEditor && state.mode === "edit") { state.mode = "view"; state.editingDraft = null; }
    if (!isEditor && typeof lessonPageState !== "undefined" && lessonPageState && lessonPageState.view === "form") {
      lessonPageState.view = lessonPageState.editId ? "reader" : (lessonPageState.category ? "category" : "home");
    }
    renderAll();
    if (document.getElementById("app").getAttribute("data-current-page") === "lessons" && typeof renderBiblicalLessons === "function") renderBiblicalLessons();
    if (typeof refreshSoulVerseEditorAccess === "function") refreshSoulVerseEditorAccess();
    if (isEditor && changed) flushPendingQueue();
  }

  function checkEditor() {
    var email = state.session && state.session.user && state.session.user.email;
    if (!db || !email) { setCachedEditorFlag(null); applyEditorState(false); return; }
    var q = null;
    try { q = db.rpc("is_editor"); } catch (e) {}
    if (!q || !q.then) { applyEditorState(cachedEditorFlag(email)); return; }
    q.then(function (res) {
      if (res && res.error) throw res.error;
      var ok = !!(res && res.data === true);
      setCachedEditorFlag(ok ? email : null);
      applyEditorState(ok);
    }).catch(function () {
      // Offline or unreachable: trust the last answer we got for this account.
      applyEditorState(cachedEditorFlag(email));
    });
  }

  function initAuth() {
    if (!db || !db.auth) return;
    try {
      db.auth.getSession().then(function (res) {
        state.session = res && res.data ? res.data.session : null;
        checkEditor();
      }).catch(function () { checkEditor(); });
      db.auth.onAuthStateChange(function (event, session) {
        state.session = session;
        setTimeout(checkEditor, 0);
      });
    } catch (e) {}
  }

  function signOutEditor() {
    if (!db || !db.auth) return;
    var done = function () { state.session = null; setCachedEditorFlag(null); applyEditorState(false); };
    try { db.auth.signOut({ scope: "local" }).then(done, done); } catch (e) { done(); }
  }

  var authScrim = document.getElementById("authModalScrim");
  var authForm = document.getElementById("authForm");
  var authError = document.getElementById("authError");
  var authSubmit = document.getElementById("authSubmit");

  function openAuthModal() {
    authError.textContent = "";
    authScrim.classList.add("open");
    setTimeout(function () { document.getElementById("authEmail").focus(); }, 0);
  }

  function closeAuthModal() {
    authScrim.classList.remove("open");
    document.getElementById("authPassword").value = "";
  }

  authForm.addEventListener("submit", function (e) {
    e.preventDefault();
    if (!db || !db.auth) { authError.textContent = "Sign-in isn't available right now."; return; }
    var email = document.getElementById("authEmail").value.trim();
    var password = document.getElementById("authPassword").value;
    if (!email || !password) return;
    authSubmit.disabled = true;
    authError.textContent = "";
    var failed = function (msg) { authSubmit.disabled = false; authError.textContent = msg; };
    db.auth.signInWithPassword({ email: email, password: password }).then(function (res) {
      if (res && res.error) {
        failed(/invalid|credentials/i.test(res.error.message || "")
          ? "Wrong email or password."
          : "Couldn't sign in. Check your connection and try again.");
        return;
      }
      authSubmit.disabled = false;
      closeAuthModal();
    }).catch(function () { failed("Couldn't sign in. Check your connection and try again."); });
  });
  document.getElementById("authModalClose").addEventListener("click", closeAuthModal);
  authScrim.addEventListener("click", function (e) { if (e.target === authScrim) closeAuthModal(); });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && authScrim.classList.contains("open")) closeAuthModal();
  });

  function renderAuthRow() {
    var row = document.getElementById("authRow");
    if (!row) return;
    row.innerHTML = "";
    if (!db || !db.auth) { row.style.display = "none"; return; }
    row.style.display = "";
    var email = state.session && state.session.user && state.session.user.email;
    if (email) {
      row.appendChild(el("span", "who", state.isEditor ? "Editor: " + email : email + " (view only)"));
      var out = el("button", "text-btn", "Sign out");
      out.addEventListener("click", signOutEditor);
      row.appendChild(out);
    } else {
      row.appendChild(el("span", "who", "View only"));
      // A quiet key icon instead of visible "Editor sign in" text.
      var inn = el("button", "text-btn auth-icon-btn");
      inn.type = "button";
      inn.setAttribute("aria-label", "Editor sign in");
      inn.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="15" r="4"/><path d="M10.85 12.15 19 4"/><path d="m18 5 3 3"/><path d="m15 8 3 3"/></svg>';
      inn.style.cssText = "opacity:.35;padding:4px 6px;line-height:0;background:none;border:0;cursor:pointer;color:inherit;";
      inn.addEventListener("mouseenter", function () { inn.style.opacity = ".8"; });
      inn.addEventListener("mouseleave", function () { inn.style.opacity = ".35"; });
      inn.addEventListener("focus", function () { inn.style.opacity = ".8"; });
      inn.addEventListener("blur", function () { inn.style.opacity = ".35"; });
      inn.addEventListener("click", openAuthModal);
      row.appendChild(inn);
    }
  }

  // 05. SHARED SUPABASE STORAGE AND PREFERENCES

  function fetchAndSetSongs() {
    if (!db) {
      state.loading = false;
      var cached = loadCachedSongs();
      state.offline = true;
      if (cached) {
        state.songs = mergeWithPending(cached);
        state.loadError = null;
      } else {
        state.loadError = "no-client";
      }
      renderAll();
      return;
    }
    db.from("songs").select("*").order("title", { ascending: true })
      .then(function (res) {
        if (res.error) throw res.error;
        var rows = res.data || [];
        if (rows.length === 0 && canEdit()) {
          // First editor to open the book — seed the two starter songs.
          // ignoreDuplicates means this is safe even if two people do it
          // at the same moment, and it never resurrects a song someone
          // deliberately deleted, since that only leaves the table with
          // rows already in it.
          return db.from("songs")
            .upsert(SAMPLE_SONGS, { onConflict: "id", ignoreDuplicates: true })
            .then(function () {
              return db.from("songs").select("*").order("title", { ascending: true });
            })
            .then(function (res2) { return res2.data || []; });
        }
        return rows;
      })
      .then(function (rows) {
        state.songs = rows;
        state.loading = false;
        state.loadError = null;
        state.offline = false;
        saveCachedSongs(rows);
        renderAll();
        flushPendingQueue();
      })
      .catch(function () {
        // No connection (or Supabase unreachable) — fall back to the
        // last synced copy so the book is still readable and editable.
        var cached = loadCachedSongs();
        state.loading = false;
        state.offline = true;
        if (cached) {
          state.songs = mergeWithPending(cached);
          state.loadError = null;
        } else {
          state.loadError = "fetch-failed";
        }
        renderAll();
      });
  }

  function mergeWithPending(songs) {
    var queue = loadPendingQueue();
    if (queue.length === 0) return songs;
    var byId = {};
    songs.forEach(function (s) { byId[s.id] = s; });
    queue.forEach(function (change) {
      if (change.type === "delete") delete byId[change.id];
      else byId[change.song.id] = change.song;
    });
    return Object.keys(byId).map(function (id) { return byId[id]; });
  }

  function upsertSongRemote(song) {
    if (!db || !navigator.onLine) {
      queueChange({ type: "upsert", song: song });
      return;
    }
    db.from("songs").upsert(song, { onConflict: "id" }).then(function (res) {
      if (res && res.error) throw res.error;
    }).catch(function () {
      queueChange({ type: "upsert", song: song });
    });
  }

  function deleteSongRemote(id) {
    if (!db || !navigator.onLine) {
      queueChange({ type: "delete", id: id });
      return;
    }
    db.from("songs").delete().eq("id", id).then(function (res) {
      if (res && res.error) throw res.error;
    }).catch(function () {
      queueChange({ type: "delete", id: id });
    });
  }

  function subscribeRealtime() {
    if (!db) return;
    db.channel("songs-sync")
      .on("postgres_changes", { event: "*", schema: "public", table: "songs" }, function () {
        fetchAndSetSongs();
      })
      .subscribe();
  }

  function loadPrefs() {
    try {
      var theme = window.localStorage.getItem(THEME_KEY);
      if (theme === "dark" || theme === "light") {
        document.documentElement.setAttribute("data-theme", theme);
      }
    } catch (e) {}
    try {
      var fs = parseFloat(window.localStorage.getItem(FONT_KEY));
      if (fs && fs >= 12 && fs <= 28) state.fontSize = fs;
    } catch (e) {}
    try {
      if (window.localStorage.getItem(CHORDS_KEY) === "off") state.showChords = false;
    } catch (e) {}
    try {
      if (window.localStorage.getItem(SIDE_KEY) === "hidden") state.sideHidden = true;
    } catch (e) {}
  }

  function savePrefs() {
    try {
      var theme = document.documentElement.getAttribute("data-theme") || "";
      window.localStorage.setItem(THEME_KEY, theme);
      window.localStorage.setItem(FONT_KEY, String(state.fontSize));
      window.localStorage.setItem(CHORDS_KEY, state.showChords ? "on" : "off");
      window.localStorage.setItem(SIDE_KEY, state.sideHidden ? "hidden" : "shown");
    } catch (e) {}
  }

  // 06. CHORD TRANSPOSITION

  var SHARP_SCALE = ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];
  var FLAT_TO_SHARP = { "Db":"C#","Eb":"D#","Gb":"F#","Ab":"G#","Bb":"A#","Cb":"B","Fb":"E" };

  function transposeNote(note, semitones) {
    var normalized = FLAT_TO_SHARP[note] || note;
    var idx = SHARP_SCALE.indexOf(normalized);
    if (idx === -1) return note;
    idx = (idx + semitones % 12 + 12) % 12;
    return SHARP_SCALE[idx];
  }

  function transposeChord(chord, semitones) {
    if (!semitones) return chord;
    return chord.replace(/[A-G][#b]?/g, function (m) {
      return transposeNote(m, semitones);
    });
  }

  // 06. CHORDPRO LINE PARSING

  function buildLine(rawLine, semitones) {
    var regex = /\[([^\]]+)\]/g;
    var lyric = "";
    var entries = [];
    var lastIndex = 0;
    var match;
    while ((match = regex.exec(rawLine)) !== null) {
      lyric += rawLine.slice(lastIndex, match.index);
      entries.push({ pos: lyric.length, chord: transposeChord(match[1], semitones) });
      lastIndex = regex.lastIndex;
    }
    lyric += rawLine.slice(lastIndex);

    var chordLine = "";
    var segments = [];
    entries.forEach(function (entry) {
      var pos = entry.pos;
      if (pos < chordLine.length) pos = chordLine.length;
      var gap = pos - chordLine.length;
      while (chordLine.length < pos) chordLine += " ";
      chordLine += entry.chord + " ";
      segments.push({ gap: gap, chord: entry.chord });
    });

    return { chordLine: chordLine, lyric: lyric, hasChords: entries.length > 0, segments: segments };
  }

  // 07. CHORD SHAPES AND TONES

  var E_SHAPE = {
    "":     [0, 2, 2, 1, 0, 0],
    "m":    [0, 2, 2, 0, 0, 0],
    "7":    [0, 2, 0, 1, 0, 0],
    "m7":   [0, 2, 0, 0, 0, 0],
    "maj7": [0, 2, 1, 1, 0, 0]
  };
  var A_SHAPE = {
    "":     ["x", 0, 2, 2, 2, 0],
    "m":    ["x", 0, 2, 2, 1, 0],
    "7":    ["x", 0, 2, 0, 2, 0],
    "m7":   ["x", 0, 2, 0, 1, 0],
    "maj7": ["x", 0, 2, 1, 2, 0],
    "sus2": ["x", 0, 2, 2, 0, 0],
    "sus4": ["x", 0, 2, 2, 3, 0]
  };

  // Real first-position fingerings for roots whose open shape isn't a plain
  // E-shape or A-shape barre (C and D families, plus a few common extras).
  var OPEN_CHORDS = {
    "C":      ["x", 3, 2, 0, 1, 0],
    "C7":     ["x", 3, 2, 3, 1, 0],
    "Cmaj7":  ["x", 3, 2, 0, 0, 0],
    "D":      ["x", "x", 0, 2, 3, 2],
    "Dm":     ["x", "x", 0, 2, 3, 1],
    "D7":     ["x", "x", 0, 2, 1, 2],
    "Dmaj7":  ["x", "x", 0, 2, 2, 2],
    "Dsus2":  ["x", "x", 0, 2, 3, 0],
    "Dsus4":  ["x", "x", 0, 2, 3, 3],
    "G":      [3, 2, 0, 0, 0, 3],
    "G7":     [3, 2, 0, 0, 0, 1],
    "Fmaj7":  ["x", "x", 3, 2, 1, 0],
    "B7":     ["x", 2, 1, 2, 0, 2]
  };

  var PIANO_INTERVALS = {
    "":      [0, 4, 7],
    "m":     [0, 3, 7],
    "7":     [0, 4, 7, 10],
    "m7":    [0, 3, 7, 10],
    "maj7":  [0, 4, 7, 11],
    "sus2":  [0, 2, 7],
    "sus4":  [0, 5, 7],
    "dim":   [0, 3, 6],
    "dim7":  [0, 3, 6, 9],
    "m7b5":  [0, 3, 6, 10],
    "aug":   [0, 4, 8],
    "6":     [0, 4, 7, 9],
    "m6":    [0, 3, 7, 9],
    "9":     [0, 2, 4, 7, 10],
    "add9":  [0, 2, 4, 7],
    "m9":    [0, 2, 3, 7, 10]
  };

  var QUALITY_PATTERNS = [
    [/^maj7$/i, "maj7"], [/^M7$/, "maj7"], [/^\u03947$/, "maj7"],
    [/^m7b5$/i, "m7b5"], [/^m7-5$/i, "m7b5"], [/^\u00f8$/, "m7b5"],
    [/^m7$/i, "m7"], [/^min7$/i, "m7"], [/^-7$/, "m7"],
    [/^m9$/i, "m9"], [/^min9$/i, "m9"],
    [/^add9$/i, "add9"],
    [/^9$/, "9"],
    [/^dim7$/i, "dim7"],
    [/^dim$/i, "dim"], [/^\u00b0$/, "dim"],
    [/^aug$/i, "aug"], [/^\+$/, "aug"],
    [/^sus2$/i, "sus2"],
    [/^sus4$/i, "sus4"], [/^sus$/i, "sus4"],
    [/^6$/, "6"],
    [/^m6$/i, "m6"], [/^min6$/i, "m6"],
    [/^7$/, "7"],
    [/^m$/i, "m"], [/^min$/i, "m"], [/^-$/, "m"],
    [/^maj$/i, ""], [/^M$/, ""],
    [/^$/, ""]
  ];

  function parseChordSymbol(sym) {
    var s = (sym || "").trim();
    var bass = null;
    var slashIdx = s.indexOf("/");
    if (slashIdx !== -1) { bass = s.slice(slashIdx + 1).trim(); s = s.slice(0, slashIdx); }
    var m = s.match(/^([A-G])([#b]?)(.*)$/);
    if (!m) return null;
    var root = m[1] + m[2];
    var normalized = FLAT_TO_SHARP[root] || root;
    var rootIdx = SHARP_SCALE.indexOf(normalized);
    if (rootIdx === -1) return null;
    var quality = null;
    var rawQuality = (m[3] || "").trim();
    for (var i = 0; i < QUALITY_PATTERNS.length; i++) {
      if (QUALITY_PATTERNS[i][0].test(rawQuality)) { quality = QUALITY_PATTERNS[i][1]; break; }
    }
    return { root: root, rootIdx: rootIdx, quality: quality, rawQuality: rawQuality, bass: bass };
  }

  function getGuitarShape(rootIdx, quality) {
    var openKey = SHARP_SCALE[rootIdx] + quality;
    if (OPEN_CHORDS[openKey]) {
      return { frets: OPEN_CHORDS[openKey].slice(), barreFret: 0 };
    }
    var eIdx = SHARP_SCALE.indexOf("E");
    var aIdx = SHARP_SCALE.indexOf("A");
    var options = [];
    if (E_SHAPE[quality]) {
      var d1 = (rootIdx - eIdx + 12) % 12;
      options.push({ frets: E_SHAPE[quality].map(function (v) { return v === "x" ? "x" : v + d1; }), barreFret: d1 });
    }
    if (A_SHAPE[quality]) {
      var d2 = (rootIdx - aIdx + 12) % 12;
      options.push({ frets: A_SHAPE[quality].map(function (v) { return v === "x" ? "x" : v + d2; }), barreFret: d2 });
    }
    if (options.length === 0) return null;
    options.sort(function (a, b) {
      var aMax = Math.max.apply(null, a.frets.filter(function (f) { return f !== "x"; }));
      var bMax = Math.max.apply(null, b.frets.filter(function (f) { return f !== "x"; }));
      return aMax - bMax;
    });
    return options[0];
  }

  function getPianoTones(rootIdx, quality) {
    var intervals = PIANO_INTERVALS[quality];
    if (!intervals) return null;
    return intervals.map(function (iv) { return (rootIdx + iv) % 12; });
  }

  // 07. CHORD DIAGRAM SVG BUILDERS

  var NOTE_LABELS = ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];

  function svgEl(name, attrs) {
    var e = document.createElementNS("http://www.w3.org/2000/svg", name);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    return e;
  }

  function buildGuitarSVG(shape) {
    var frets = shape.frets;
    var d = shape.barreFret;
    var left = 26, top = 30, colGap = 18, rowH = 22, rows = 4;
    var width = left + colGap * 5 + 20;
    var height = top + rowH * rows + 14;
    var svg = svgEl("svg", { viewBox: "0 0 " + width + " " + height, width: width, height: height, role: "img", "aria-label": "Guitar chord diagram" });

    if (d > 0) {
      var lbl = svgEl("text", { x: left - 10, y: top + rowH * 0.65, "font-size": 11, "text-anchor": "end", fill: "var(--ink-soft)", "font-family": "var(--font-ui)" });
      lbl.textContent = (d + 1) + "fr";
      svg.appendChild(lbl);
    }

    // nut or top border
    svg.appendChild(svgEl("line", { x1: left, y1: top, x2: left + colGap * 5, y2: top, stroke: "var(--ink)", "stroke-width": d === 0 ? 3 : 1.5 }));
    for (var r = 1; r <= rows; r++) {
      svg.appendChild(svgEl("line", { x1: left, y1: top + r * rowH, x2: left + colGap * 5, y2: top + r * rowH, stroke: "var(--rule)", "stroke-width": 1 }));
    }
    for (var c = 0; c < 6; c++) {
      svg.appendChild(svgEl("line", { x1: left + c * colGap, y1: top, x2: left + c * colGap, y2: top + rows * rowH, stroke: "var(--rule)", "stroke-width": 1 }));
    }

    var barreStrings = [];
    frets.forEach(function (v, i) { if (v !== "x") barreStrings.push(i); });
    if (d > 0 && barreStrings.length > 1) {
      var bx1 = left + barreStrings[0] * colGap;
      var bx2 = left + barreStrings[barreStrings.length - 1] * colGap;
      svg.appendChild(svgEl("line", { x1: bx1, y1: top + rowH * 0.5, x2: bx2, y2: top + rowH * 0.5, stroke: "var(--amber-deep)", "stroke-width": 9, "stroke-linecap": "round", opacity: 0.9 }));
    }

    frets.forEach(function (v, i) {
      var x = left + i * colGap;
      if (v === "x") {
        var xt = svgEl("text", { x: x, y: top - 10, "font-size": 13, "text-anchor": "middle", fill: "var(--ink-faint)", "font-family": "var(--font-ui)" });
        xt.textContent = "\u00d7";
        svg.appendChild(xt);
      } else if (d === 0 && v === 0) {
        svg.appendChild(svgEl("circle", { cx: x, cy: top - 11, r: 4.5, fill: "none", stroke: "var(--ink-soft)", "stroke-width": 1.5 }));
      } else {
        var cy = top + (v - d + 0.5) * rowH;
        svg.appendChild(svgEl("circle", { cx: x, cy: cy, r: 6, fill: "var(--amber-deep)" }));
      }
    });

    return svg;
  }

  function buildPianoSVG(rootIdx, tones) {
    var whiteOrder = [0, 2, 4, 5, 7, 9, 11];
    var blackOrder = [1, 3, null, 6, 8, 10, null];
    var wW = 30, wH = 100, bW = 18, bH = 62;
    var width = wW * 7, height = wH + 6;
    var svg = svgEl("svg", { viewBox: "0 0 " + width + " " + height, width: width, height: height, role: "img", "aria-label": "Piano chord diagram" });

    whiteOrder.forEach(function (pc, i) {
      var isTone = tones.indexOf(pc) !== -1;
      var isRoot = pc === rootIdx;
      svg.appendChild(svgEl("rect", {
        x: i * wW, y: 0, width: wW - 1, height: wH,
        fill: isRoot ? "var(--amber-deep)" : (isTone ? "var(--amber-wash)" : "var(--paper-raised)"),
        stroke: "var(--rule)", "stroke-width": 1, rx: 2
      }));
    });
    blackOrder.forEach(function (pc, i) {
      if (pc === null) return;
      var isTone = tones.indexOf(pc) !== -1;
      var isRoot = pc === rootIdx;
      var x = (i + 1) * wW - bW / 2;
      svg.appendChild(svgEl("rect", {
        x: x, y: 0, width: bW, height: bH,
        fill: isRoot ? "var(--amber-deep)" : (isTone ? "var(--amber)" : "var(--ink)"),
        stroke: "var(--paper-raised)", "stroke-width": 1, rx: 2
      }));
    });

    return svg;
  }

  // 08. CHORD INFORMATION MODAL

  var chordModalScrim = document.getElementById("chordModalScrim");
  var chordModalTitle = document.getElementById("chordModalTitle");
  var chordModalBody = document.getElementById("chordModalBody");
  var chordModalClose = document.getElementById("chordModalClose");

  function openChordModal(chordLabel) {
    chordModalTitle.textContent = chordLabel;
    chordModalBody.innerHTML = "";

    var parsed = parseChordSymbol(chordLabel);
    if (!parsed || parsed.quality === null) {
      var note = el("div", "diagram-note", "This chord's written as \u201c" + chordLabel + "\u201d \u2014 not a shape I recognize yet, so there's no diagram to show.");
      chordModalBody.appendChild(note);
      chordModalScrim.classList.add("open");
      return;
    }

    var guitarShape = getGuitarShape(parsed.rootIdx, parsed.quality);
    var guitarBlock = el("div", "diagram-block");
    if (guitarShape) {
      guitarBlock.appendChild(buildGuitarSVG(guitarShape));
      guitarBlock.appendChild(el("div", "diagram-caption", "GUITAR"));
    } else {
      guitarBlock.appendChild(el("div", "diagram-note", "No guitar voicing on file for this one \u2014 try the piano shape below to hear it."));
    }
    chordModalBody.appendChild(guitarBlock);

    var tones = getPianoTones(parsed.rootIdx, parsed.quality);
    if (tones) {
      var pianoBlock = el("div", "diagram-block");
      pianoBlock.appendChild(buildPianoSVG(parsed.rootIdx, tones));
      pianoBlock.appendChild(el("div", "diagram-caption", "PIANO"));
      var uniqueTones = tones.filter(function (t, i) { return tones.indexOf(t) === i; });
      pianoBlock.appendChild(el("div", "tone-list", uniqueTones.map(function (t) { return NOTE_LABELS[t]; }).join(", ")));
      chordModalBody.appendChild(pianoBlock);
    }

    chordModalScrim.classList.add("open");
  }

  function closeChordModal() {
    chordModalScrim.classList.remove("open");
  }

  chordModalClose.addEventListener("click", closeChordModal);
  chordModalScrim.addEventListener("click", function (e) {
    if (e.target === chordModalScrim) closeChordModal();
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && chordModalScrim.classList.contains("open")) closeChordModal();
  });

  // 09. HYMN LIST, STAGE, AND EDITOR RENDERING

  var stageEl = document.getElementById("stage");
  var songListEl = document.getElementById("songList");

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    return e;
  }

  // BIBLICAL LESSONS — separate from the Hymns stage and song data.
  var BIBLICAL_LESSONS = [
  {
    "id": "doctrine-bible",
    "title": "Ang Awtoridad ug Inspirasyon sa Bibliya",
    "body": "Ang Bibliya mao ang Pulong sa Dios ug kasaligan nga sukdanan sa pagtuo ug pagkinabuhi.\n\nMga basahon: 2 Timoteo 3:16-17; 2 Pedro 1:20-21; Salmo 119:105.\n\nPangunang pagtulon-an: Ang Kasulatan gihatag sa Dios ug nagatudlo kanato sa kamatuoran, pagtul-id, ug matarong nga pagkinabuhi. Ang matag magtutuo kinahanglan mobasa, magtuon, ug motuman niini.",
    "order": 1,
    "category": "Fundamental Bible Doctrines"
  },
  {
    "id": "doctrine-god",
    "title": "Ang Doktrina sa Dios",
    "body": "Adunay usa lamang ka buhi ug matuod nga Dios. Siya balaan, matarong, mahigugmaon, walay sinugdanan ug walay katapusan.\n\nMga basahon: Deuteronomio 6:4; Salmo 90:2; Juan 4:24.\n\nPangunang pagtulon-an: Simbaha ang Dios lamang ug salig sa Iyang kinaiya ug saad.",
    "order": 2,
    "category": "Fundamental Bible Doctrines"
  },
  {
    "id": "doctrine-christ",
    "title": "Ang Pagka-Dios ni Jesu-Cristo",
    "body": "Si Jesu-Cristo mao ang Anak sa Dios, Dios nga nagpakatawo, ug bugtong Manluluwas.\n\nMga basahon: Juan 1:1,14; Colosas 2:9; Juan 14:6.\n\nPangunang pagtulon-an: Si Jesus dili lamang magtutudlo; Siya ang Ginoo ug Manluluwas nga namatay ug nabanhaw alang kanato.",
    "order": 3,
    "category": "Fundamental Bible Doctrines"
  },
  {
    "id": "doctrine-spirit",
    "title": "Ang Balaang Espiritu",
    "body": "Ang Balaang Espiritu Dios ug nagapuyo sa magtutuo, nagatudlo, nagagiya, ug nagahatag gahum sa pagsaksi.\n\nMga basahon: Juan 14:16-17,26; Buhat 1:8; Efeso 1:13-14.",
    "order": 4,
    "category": "Fundamental Bible Doctrines"
  },
  {
    "id": "doctrine-sin",
    "title": "Ang Pagkamakasasala sa Tawo",
    "body": "Ang tanang tawo nakasala ug nagkinahanglan sa kaluwasan nga gikan sa Dios.\n\nMga basahon: Roma 3:10,23; Roma 6:23; Isaias 53:6.\n\nAng sala nagbulag sa tawo gikan sa Dios, apan si Cristo naghatag sa dalan sa pagpasig-uli.",
    "order": 5,
    "category": "Fundamental Bible Doctrines"
  },
  {
    "id": "doctrine-salvation",
    "title": "Ang Kaluwasan Pinaagi sa Grasya",
    "body": "Ang kaluwasan gasa sa Dios pinaagi sa grasya, madawat pinaagi sa pagtuo kang Jesu-Cristo; dili kini maangkon pinaagi sa maayong buhat.\n\nMga basahon: Efeso 2:8-9; Tito 3:5; Roma 5:8.",
    "order": 6,
    "category": "Fundamental Bible Doctrines"
  },
  {
    "id": "doctrine-repentance",
    "title": "Ang Paghinulsol ug Pagtuo",
    "body": "Ang paghinulsol mao ang pag-usab sa hunahuna mahitungod sa sala ug pagbalik ngadto sa Dios. Ang pagtuo mao ang pagsalig kang Jesu-Cristo isip Manluluwas.\n\nMga basahon: Buhat 20:21; Marcos 1:15; Roma 10:9-10.",
    "order": 7,
    "category": "Fundamental Bible Doctrines"
  },
  {
    "id": "doctrine-security",
    "title": "Ang Kasegurohan sa Kaluwasan",
    "body": "Ang magtutuo makasalig sa saad sa Dios nga Siya magatipig sa Iyang mga anak.\n\nMga basahon: Juan 10:27-29; Roma 8:38-39; 1 Juan 5:11-13.",
    "order": 8,
    "category": "Fundamental Bible Doctrines"
  },
  {
    "id": "doctrine-church",
    "title": "Ang Lokal nga Iglesia sa Bag-ong Tugon",
    "body": "Ang lokal nga iglesia usa ka pundok sa mga magtutuo nga nagatigom aron mosimba, magtinabangay, magtudlo sa Pulong, ug motuman sa sugo ni Cristo.\n\nMga basahon: Buhat 2:41-42; 1 Corinto 12:27; Hebreo 10:24-25.",
    "order": 9,
    "category": "Fundamental Bible Doctrines"
  },
  {
    "id": "doctrine-ordinances",
    "title": "Ang Bautismo ug Panihapon sa Ginoo",
    "body": "Ang bautismo sa magtutuo naghulagway sa iyang pag-ila kang Cristo sa Iyang kamatayon, paglubong, ug pagkabanhaw. Ang Panihapon sa Ginoo usa ka handumanan sa Iyang halad.\n\nMga basahon: Roma 6:3-4; 1 Corinto 11:23-26.",
    "order": 10,
    "category": "Fundamental Bible Doctrines"
  },
  {
    "id": "doctrine-prayer",
    "title": "Ang Pag-ampo ug Kristohanong Pagkinabuhi",
    "body": "Ang magtutuo gitawag sa pag-ampo, pagtubo sa pagtuo, pagpakita sa gugma, ug pagkinabuhi nga makapahimuot sa Dios.\n\nMga basahon: 1 Tesalonica 5:17; Galacia 5:22-23; Colosas 3:12-17.",
    "order": 11,
    "category": "Fundamental Bible Doctrines"
  },
  {
    "id": "doctrine-return",
    "title": "Ang Ikaduhang Pag-anhi ni Cristo",
    "body": "Ang Bibliya nagtudlo nga mobalik si Jesu-Cristo sumala sa Iyang saad. Busa magkinabuhi kita nga matinud-anon ug andam.\n\nMga basahon: Juan 14:1-3; Buhat 1:11; Tito 2:13.",
    "order": 12,
    "category": "Fundamental Bible Doctrines"
  },
  {
    "id": "doctrine-heaven-hell",
    "title": "Ang Langit ug Impiyerno",
    "body": "Ang Bibliya nagtudlo sa walay katapusang padulngan sa tawo. Ang Dios matarong ug ang kaluwasan anaa lamang kang Cristo.\n\nMga basahon: Juan 14:1-3; Pinadayag 20:11-15; Mateo 25:46.",
    "order": 13,
    "category": "Fundamental Bible Doctrines"
  },
  {
    "id": "doctrine-evangelism",
    "title": "Ang Ebanghelyo ug mga Misyon",
    "body": "Ang iglesia ug matag magtutuo adunay responsibilidad sa pagpaambit sa maayong balita ni Jesu-Cristo ug pagtabang sa pagtudlo sa tanang nasud.\n\nMga basahon: Roma 1:16; Mateo 28:19-20; Buhat 1:8.",
    "order": 14,
    "category": "Fundamental Bible Doctrines"
  },
  {
    "id": "doctrine-great-commission",
    "title": "Ang Dakong Sugo",
    "body": "Gisugo ni Jesus ang Iyang mga tinun-an sa paghimo og mga tinun-an sa tanang kanasoran, pagbautismo, ug pagtudlo sa pagtuman sa Iyang mga sugo.\n\nMga basahon: Mateo 28:18-20.",
    "order": 15,
    "category": "Fundamental Bible Doctrines"
  },
  {
    "id": "ss-creation",
    "title": "Ang Dios Naghimo sa Kalibutan",
    "body": "Ang Dios mao ang Magbubuhat sa langit ug yuta ug sa tanang butang nga anaa niini. Ang Iyang paglalang nagpakita sa Iyang gahum ug kaalam.\n\nMga basahon: Genesis 1:1; Genesis 1:26-31; Salmo 19:1.",
    "order": 16,
    "category": "Sunday School Lessons"
  },
  {
    "id": "ss-noah",
    "title": "Si Noe ug ang Arka",
    "body": "Si Noe mituman sa Dios bisan pa nga wala mosunod ang kadaghanan. Ang iyang kinabuhi nagpahinumdom kanato sa pagtuo ug pagkamasinugtanon.\n\nMga basahon: Genesis 6:9-22; Genesis 7:1-5; Hebreo 11:7.",
    "order": 17,
    "category": "Sunday School Lessons"
  },
  {
    "id": "ss-abraham",
    "title": "Ang Tawag sa Dios kang Abraham",
    "body": "Gitawag sa Dios si Abraham ug misaad nga panalanginan siya. Mitubag si Abraham pinaagi sa pagtuo ug pagsunod.\n\nMga basahon: Genesis 12:1-4; Genesis 15:1-6; Hebreo 11:8-10.",
    "order": 18,
    "category": "Sunday School Lessons"
  },
  {
    "id": "ss-moses",
    "title": "Si Moises ug ang Pagpagawas sa Israel",
    "body": "Gigamit sa Dios si Moises sa pagpangulo sa Israel gikan sa pagkaulipon sa Ehipto. Ang Dios matinumanon sa Iyang mga saad.\n\nMga basahon: Exodo 3:1-12; Exodo 12:31-42; Exodo 14:13-31.",
    "order": 19,
    "category": "Sunday School Lessons"
  },
  {
    "id": "ss-birth-jesus",
    "title": "Ang Pagkatawo ni Jesu-Cristo",
    "body": "Natuman ang saad sa Dios sa pagpadala sa Manluluwas. Ang pagkatawo ni Jesus nagdala sa maayong balita sa kaluwasan.\n\nMga basahon: Lucas 1:26-38; Lucas 2:1-20; Mateo 1:18-25.",
    "order": 20,
    "category": "Sunday School Lessons"
  },
  {
    "id": "ss-miracles",
    "title": "Ang mga Milagro ni Jesus",
    "body": "Ang mga milagro ni Jesus nagpakita sa Iyang gahum ug kalooy ug nagpamatuod sa Iyang pagkatawo.\n\nMga basahon: Marcos 4:35-41; Juan 6:1-14; Juan 11:1-44.",
    "order": 21,
    "category": "Sunday School Lessons"
  },
  {
    "id": "ss-cross-resurrection",
    "title": "Ang Kamatayon ug Pagkabanhaw ni Cristo",
    "body": "Namatay si Jesus alang sa atong mga sala ug nabanhaw sa ikatulong adlaw. Kini ang sentro sa mensahe sa Ebanghelyo.\n\nMga basahon: 1 Corinto 15:1-8; Isaias 53:4-6; Lucas 24:1-8.",
    "order": 22,
    "category": "Sunday School Lessons"
  },
  {
    "id": "ss-prayer",
    "title": "Pag-ampo ug Pagsalig sa Dios",
    "body": "Gitudloan kita ni Jesus sa pag-ampo ug pagsalig sa atong Langitnong Amahan. Ang pag-ampo dili pasundayag kondili kinasingkasing nga pakig-uban sa Dios.\n\nMga basahon: Mateo 6:5-13; Filipos 4:6-7; 1 Pedro 5:7.",
    "order": 23,
    "category": "Sunday School Lessons"
  }
];
  var lessonPageState = { view: "reader", category: "Discipleship Lessons", lessonId: "", query: "" };
  var lessonsPageEl = document.getElementById("lessonsPage");
  var lessonContentEl = document.getElementById("lessonContent");
  var LESSONS_CACHE_KEY = "songbook:lessons";

  function normalizeLesson(row) {
    return { id: row.id, title: row.title, body: row.body, order: Number(row.sort_order || row.order || 0), category: row.category };
  }

  function cacheLessons() {
    try { localStorage.setItem(LESSONS_CACHE_KEY, JSON.stringify(BIBLICAL_LESSONS)); } catch (e) {}
  }

  var LESSONS_DELETED_KEY = "songbook:lessons:deleted";

  function getDeletedLessonIds() {
    try {
      var ids = JSON.parse(localStorage.getItem(LESSONS_DELETED_KEY) || "[]");
      return Array.isArray(ids) ? ids : [];
    } catch (e) { return []; }
  }

  function markLessonDeleted(id) {
    var ids = getDeletedLessonIds();
    if (ids.indexOf(id) < 0) ids.push(id);
    try { localStorage.setItem(LESSONS_DELETED_KEY, JSON.stringify(ids)); } catch (e) {}
  }

  function withoutDeletedLessons(list) {
    var gone = getDeletedLessonIds();
    return list.filter(function (lesson) { return gone.indexOf(lesson.id) < 0; });
  }

  function loadCachedLessons() {
    try {
      var cached = JSON.parse(localStorage.getItem(LESSONS_CACHE_KEY) || "null");
      if (Array.isArray(cached)) {
        // Trust the cache as-is (even when empty) so deleted lessons stay deleted.
        BIBLICAL_LESSONS = withoutDeletedLessons(cached);
      } else {
        BIBLICAL_LESSONS = withoutDeletedLessons(BIBLICAL_LESSONS);
      }
    } catch (e) {}
  }

  function loadBiblicalLessons() {
    if (!db) return;
    db.from("biblical_lessons").select("id,title,body,sort_order,category").order("sort_order", { ascending: true })
      .then(function (res) {
        if (res.error) throw res.error;
        if (Array.isArray(res.data)) {
          var serverLessons = res.data.map(normalizeLesson);
          BIBLICAL_LESSONS = withoutDeletedLessons(serverLessons);
          cacheLessons();
          renderBiblicalLessons();
        }
      }).catch(function () {});
  }

  function lessonsInCategory(category) {
    return BIBLICAL_LESSONS.filter(function (lesson) { return lesson.category === category; })
      .sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
  }

  function renderLessonSidebar() {
    syncSidebarChrome();
    songListEl.innerHTML = "";
    var q = (document.getElementById("searchInput").value || "").toLowerCase().trim();
    var items = lessonsInCategory("Discipleship Lessons").filter(function (lesson) {
      return !q || lesson.title.toLowerCase().indexOf(q) !== -1 || lesson.body.toLowerCase().indexOf(q) !== -1;
    });
    items.forEach(function (lesson, index) {
      var button = el("button", "song-card" + (lesson.id === lessonPageState.lessonId ? " active" : ""));
      button.type = "button";
      button.setAttribute("data-open-lesson", lesson.id);
      button.setAttribute("aria-current", lesson.id === lessonPageState.lessonId ? "page" : "false");
      button.appendChild(el("div", "t", lesson.title));
      button.addEventListener("click", function () {
        lessonPageState.lessonId = lesson.id;
        lessonPageState.view = "reader";
        renderBiblicalLessons();
        closeDrawer();
      });
      songListEl.appendChild(button);
    });
    if (!items.length) songListEl.appendChild(el("div", "empty-list", "No lessons match that search."));
  }

  function renderLessonHome() {
    var first = lessonsInCategory("Discipleship Lessons")[0];
    if (first) { lessonPageState.lessonId = first.id; lessonPageState.view = "reader"; renderLessonReader(); }
  }

  function renderLessonCategory() {
    lessonContentEl.innerHTML = "";
    var category = lessonPageState.category;
    var items = lessonsInCategory("Discipleship Lessons");
    lessonContentEl.appendChild(el("p", "page-eyebrow", "DISCIPLESHIP LESSONS"));
    var back = el("button", "lesson-back-btn", "← Balik sa mga kategoriya");
    back.type = "button";
    back.setAttribute("data-lesson-action", "home");
    lessonContentEl.appendChild(back);
    lessonContentEl.appendChild(el("h1", null, category));
    var categoryDescription = category === "Fundamental Bible Doctrines"
      ? "Mga sukaranang doktrina ug pagtulon-an sa atong pagtuo."
      : category === "Sunday School Lessons"
        ? "Mga leksyon sa Bibliya nga angay gamiton sa pagtudlo sa Sunday School."
        : "Mga leksyon sa Cebuano alang sa pagtubo ug pag-alagad isip tinun-an ni Jesu-Cristo.";
    lessonContentEl.appendChild(el("p", "page-intro", categoryDescription));
    var toolbar = el("div", "lesson-toolbar");
    var search = el("input", "lesson-search");
    search.type = "search";
    search.placeholder = "Pangitaa ang leksyon...";
    search.value = lessonPageState.query;
    search.setAttribute("aria-label", "Pangitaa ang leksyon");
    toolbar.appendChild(search);
    lessonContentEl.appendChild(toolbar);
    var list = el("div", "lesson-list");
    var q = lessonPageState.query.toLowerCase().trim();
    var filtered = items.filter(function (lesson) { return !q || lesson.title.toLowerCase().indexOf(q) !== -1 || lesson.body.toLowerCase().indexOf(q) !== -1; });
    filtered.forEach(function (lesson, index) {
      var button = el("button", "lesson-list-item");
      button.type = "button";
      button.setAttribute("data-open-lesson", lesson.id);
      button.appendChild(el("span", "lesson-number", String(index + 1)));
      var copy = el("span");
      copy.appendChild(el("strong", null, lesson.title));
      var refs = lesson.body.match(/Mga basahon:([^\n]+)/i);
      copy.appendChild(el("small", null, refs ? refs[1].trim() : category));
      button.appendChild(copy);
      list.appendChild(button);
    });
    if (!filtered.length) list.appendChild(el("p", "lesson-empty", "Walay nakit-an nga leksyon. Sulayi ang laing pulong."));
    lessonContentEl.appendChild(list);
  }

  // Render the lesson's lightweight Markdown without inserting user HTML.
  function appendLessonInline(parent, text) {
    var pattern = /(\*\*[^*]+\*\*|\*[^*]+\*|__[^_]+__|_[^_]+_|~~[^~]+~~)/g;
    var last = 0, match;
    while ((match = pattern.exec(text))) {
      if (match.index > last) parent.appendChild(document.createTextNode(text.slice(last, match.index)));
      var token = match[0], node;
      if (token.slice(0, 2) === "**") { node = document.createElement("strong"); node.textContent = token.slice(2, -2); }
      else if (token.slice(0, 2) === "__") { node = document.createElement("u"); node.textContent = token.slice(2, -2); }
      else if (token.slice(0, 2) === "~~") { node = document.createElement("del"); node.textContent = token.slice(2, -2); }
      else { node = document.createElement("em"); node.textContent = token.slice(1, -1); }
      parent.appendChild(node); last = pattern.lastIndex;
    }
    if (last < text.length) parent.appendChild(document.createTextNode(text.slice(last)));
  }

  // ---- Lesson lists: bullets or numbered (1. / a. / A. / i. / I.), nested by indentation ----
  var LESSON_LIST_STYLES = [
    ["decimal", "1. 2. 3."], ["lower-alpha", "a. b. c."], ["upper-alpha", "A. B. C."],
    ["lower-roman", "i. ii. iii."], ["upper-roman", "I. II. III."], ["bullet", "\u2022 Bullets"]
  ];
  var LESSON_LEVEL_STYLES = ["decimal", "lower-alpha", "lower-roman", "decimal"];
  var LESSON_ITEM_PATTERN = /^([ ]*)(?:([-*+])|(\d+|[a-zA-Z]|[ivx]{2,}|[IVX]{2,})[.)])[ ]+(.*)$/;

  function lessonToRoman(n) {
    var map = [[1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]];
    var out = "";
    map.forEach(function (pair) { while (n >= pair[0]) { out += pair[1]; n -= pair[0]; } });
    return out;
  }

  function lessonFromRoman(text) {
    var values = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 };
    var lower = text.toLowerCase(), total = 0;
    for (var i = 0; i < lower.length; i++) {
      var current = values[lower[i]] || 0, next = values[lower[i + 1]] || 0;
      total += current < next ? -current : current;
    }
    return total;
  }

  function lessonToken(style, n) {
    if (style === "lower-alpha") return String.fromCharCode(96 + ((n - 1) % 26) + 1);
    if (style === "upper-alpha") return String.fromCharCode(64 + ((n - 1) % 26) + 1);
    if (style === "lower-roman") return lessonToRoman(n);
    if (style === "upper-roman") return lessonToRoman(n).toUpperCase();
    return String(n);
  }

  // Read one list line; returns null when the line is not a list item.
  function parseLessonItem(raw) {
    var match = String(raw).replace(/\t/g, "  ").match(LESSON_ITEM_PATTERN);
    if (!match) return null;
    var item = { indent: match[1].length, text: match[4], kind: "ul", style: "bullet", token: "", value: 1 };
    if (match[2]) return item;
    var token = match[3];
    item.kind = "ol"; item.token = token;
    if (/^\d+$/.test(token)) { item.style = "decimal"; item.value = parseInt(token, 10); }
    else if (token === "i" || /^[ivx]{2,}$/.test(token)) { item.style = "lower-roman"; item.value = lessonFromRoman(token); }
    else if (token === "I" || /^[IVX]{2,}$/.test(token)) { item.style = "upper-roman"; item.value = lessonFromRoman(token); }
    else if (token === token.toLowerCase()) { item.style = "lower-alpha"; item.value = token.charCodeAt(0) - 96; }
    else { item.style = "upper-alpha"; item.value = token.charCodeAt(0) - 64; }
    return item;
  }

  // Does this item carry on the group above it, or does it start a new list?
  function lessonContinues(group, item) {
    if (!group || group.kind !== item.kind) return false;
    if (item.kind === "ul") return true;
    if (item.style === group.style) return true;
    return item.token === lessonToken(group.style, group.count + 1);
  }

  // Rewrite list markers so numbers/letters run in order (1. 2. 3. / a. b. c.).
  function renumberLessonText(text) {
    var groups = [];
    return String(text).replace(/\r\n?/g, "\n").split("\n").map(function (raw) {
      var item = parseLessonItem(raw);
      if (!item) { if (raw.trim() !== "") groups = []; return raw; }
      while (groups.length && groups[groups.length - 1].indent > item.indent) groups.pop();
      var top = groups[groups.length - 1];
      if (top && top.indent === item.indent) {
        if (lessonContinues(top, item)) top.count += 1;
        else { groups.pop(); top = null; }
      } else top = null;
      if (!top) { top = { indent: item.indent, kind: item.kind, style: item.style, count: Math.max(1, item.value) }; groups.push(top); }
      var marker = item.kind === "ul" ? "-" : lessonToken(top.style, top.count) + ".";
      return new Array(item.indent + 1).join(" ") + marker + " " + item.text;
    }).join("\n");
  }

  function renderLessonMarkdown(container, source) {
    var lines = String(source || "").replace(/\r\n?/g, "\n").split("\n");
    var paragraph = [];
    var groups = [];
    function flushParagraph() {
      if (!paragraph.length) return;
      var p = document.createElement("p");
      appendLessonInline(p, paragraph.join(" "));
      container.appendChild(p); paragraph = [];
    }
    function closeList() { groups = []; }
    lines.forEach(function (raw) {
      var line = raw.trim();
      if (!line) { flushParagraph(); return; }
      var heading = line.match(/^(#{1,3})\s+(.+)$/);
      if (heading) {
        flushParagraph(); closeList();
        var h = document.createElement("h" + Math.min(3, heading[1].length));
        appendLessonInline(h, heading[2]); container.appendChild(h); return;
      }
      var item = parseLessonItem(raw);
      if (item && item.text.trim() === "") { flushParagraph(); return; }
      if (item) {
        flushParagraph();
        while (groups.length && groups[groups.length - 1].indent > item.indent) groups.pop();
        var top = groups[groups.length - 1];
        if (top && top.indent === item.indent) {
          if (lessonContinues(top, item)) top.count += 1;
          else { groups.pop(); top = null; }
        } else top = null;
        if (!top) {
          var parent = groups[groups.length - 1];
          var listEl = document.createElement(item.kind);
          if (item.kind === "ol") {
            listEl.style.listStyleType = item.style;
            if (item.value > 1) listEl.start = item.value;
          }
          if (parent && parent.lastLi) parent.lastLi.appendChild(listEl); else container.appendChild(listEl);
          top = { indent: item.indent, kind: item.kind, style: item.style, count: Math.max(1, item.value), el: listEl, lastLi: null };
          groups.push(top);
        }
        var li = document.createElement("li");
        appendLessonInline(li, item.text); top.el.appendChild(li); top.lastLi = li; return;
      }
      closeList();
      paragraph.push(line);
    });
    flushParagraph();
  }

  function renderLessonReader() {
    var lesson = BIBLICAL_LESSONS.find(function (item) { return item.id === lessonPageState.lessonId && item.category === "Discipleship Lessons"; });
    if (!lesson) {
      lessonContentEl.innerHTML = "";
      var empty = el("article", "lesson-reader lesson-empty-state");
      empty.appendChild(el("p", "lesson-reader-meta", "DISCIPLESHIP LESSONS"));
      empty.appendChild(el("h1", null, "Start with a lesson"));
      empty.appendChild(el("p", "page-intro", canEdit() ? "Add a lesson to begin building your discipleship library." : "No lessons are available yet. Sign in as an editor to add one."));
      if (canEdit()) {
        var firstAdd = el("button", "lesson-action-btn primary", "+ Add lesson");
        firstAdd.type = "button"; firstAdd.setAttribute("data-lesson-edit", "new");
        empty.appendChild(firstAdd);
      }
      lessonContentEl.appendChild(empty);
      return;
    }
    var items = lessonsInCategory(lesson.category);
    var index = items.findIndex(function (item) { return item.id === lesson.id; });
    lessonContentEl.innerHTML = "";
    var reader = el("article", "lesson-reader");
    reader.appendChild(el("p", "lesson-reader-meta", lesson.category));
    reader.appendChild(el("h1", null, lesson.title));
    if (canEdit()) {
      var actions = el("div", "lesson-reader-actions");
      var edit = el("button", "lesson-action-btn", "Edit lesson");
      edit.type = "button"; edit.setAttribute("data-lesson-edit", lesson.id);
      var remove = el("button", "lesson-action-btn danger", "Delete lesson");
      remove.type = "button"; remove.setAttribute("data-lesson-delete", lesson.id);
      actions.appendChild(edit); actions.appendChild(remove); reader.appendChild(actions);
    }
    var body = el("div", "lesson-reader-body");
    renderLessonMarkdown(body, lesson.body);
    reader.appendChild(body);
    reader.appendChild(el("p", "lesson-note", "Basaha ang mga bersikulo sa imong Bibliya ug gamita kini isip giya sa personal nga pagtuon o pagtudlo."));
    var nav = el("div", "lesson-reader-nav");
    var prev = el("button", "lesson-nav-btn", "← Naunang leksyon");
    prev.type = "button"; prev.disabled = index <= 0;
    prev.setAttribute("data-lesson-neighbor", index > 0 ? items[index - 1].id : "");
    var next = el("button", "lesson-nav-btn", "Sunod nga leksyon →");
    next.type = "button"; next.disabled = index >= items.length - 1;
    next.setAttribute("data-lesson-neighbor", index < items.length - 1 ? items[index + 1].id : "");
    nav.appendChild(prev); nav.appendChild(next); reader.appendChild(nav);
    lessonContentEl.appendChild(reader);
  }

  function renderBiblicalLessons() {
    if (!lessonContentEl) return;
    renderLessonSidebar();
    if (lessonPageState.view === "form") renderLessonForm();
    else if (lessonPageState.view === "category") { lessonPageState.view = "reader"; renderLessonReader(); }
    else if (lessonPageState.view === "reader") renderLessonReader();
    else renderLessonHome();
  }

  function renderLessonForm() {
    var existing = BIBLICAL_LESSONS.find(function (item) { return item.id === lessonPageState.editId; });
    lessonContentEl.innerHTML = "";
    var form = el("form", "lesson-edit-form");
    form.appendChild(el("p", "page-eyebrow", "DISCIPLESHIP LESSONS · EDITOR"));
    form.appendChild(el("h1", null, existing ? "Edit lesson" : "Add lesson"));
    var titleLabel = el("label", "lesson-field", "Lesson title");
    var title = el("input", "lesson-title-input"); title.name = "title"; title.required = true; title.maxLength = 180; title.value = existing ? existing.title : "";
    titleLabel.appendChild(title); form.appendChild(titleLabel);
    // Lessons here always belong to Discipleship Lessons, so there is no category picker.
    var category = { value: existing && existing.category ? existing.category : "Discipleship Lessons" };
    var positionLabel = el("label", "lesson-field", "Position in list (1 = first)");
    var position = el("input", "lesson-title-input"); position.name = "position"; position.type = "number"; position.min = "1"; position.step = "1";
    var currentPeers = lessonsInCategory("Discipleship Lessons");
    if (existing) {
      var existingIndex = currentPeers.sort(function (a, b) { return a.order - b.order; }).findIndex(function (item) { return item.id === existing.id; });
      position.value = String(existingIndex >= 0 ? existingIndex + 1 : currentPeers.length);
    } else {
      position.value = String(currentPeers.length + 1);
    }
    positionLabel.appendChild(position); form.appendChild(positionLabel);
    var bodyLabel = el("label", "lesson-field", "Lesson content");
    var body = el("textarea", "lesson-body-input"); body.name = "body"; body.required = true; body.rows = 14; body.value = existing ? existing.body : "";
    var formatHelp = el("p", "lesson-format-help", "Lists work like Word: click Bullets or Numbering (click again to turn off), or pick a List style (1. a. A. i. I.). Press Enter for the next item, and Enter on an empty item to finish the list. Tab makes a sub-topic, Shift+Tab goes back up. # / ## / ### make headings; **bold**, *italic*, __underline__ are supported.");
    bodyLabel.appendChild(formatHelp);
    var formatBar = el("div", "lesson-format-toolbar");

    // Run a block-level change on the whole lines touched by the selection, then tidy list numbering.
    function lessonPrefixLength(line) {
      var item = parseLessonItem(line);
      return item ? line.replace(/\t/g, "  ").length - item.text.length : 0;
    }

    // Put the text area's content back, tidy list numbering, and place the caret.
    // mode: "marker" (just after the list marker), "start", "end", or a column number.
    function commitLines(lines, lineIndex, mode) {
      body.value = renumberLessonText(lines.join("\n"));
      var after = body.value.split("\n");
      var from = after.slice(0, lineIndex).join("\n").length + (lineIndex > 0 ? 1 : 0);
      var line = after[lineIndex] || "";
      var col = typeof mode === "number" ? mode : mode === "marker" ? lessonPrefixLength(line) : mode === "end" ? line.length : 0;
      body.focus();
      body.setSelectionRange(from + Math.min(col, line.length), from + Math.min(col, line.length));
    }

    // Run a block-level change on the whole lines touched by the selection, then tidy list numbering.
    function applyBlock(transform) {
      var start = body.selectionStart;
      var collapsed = start === body.selectionEnd;
      var lineStart = body.value.lastIndexOf("\n", start - 1) + 1;
      var lineEnd = body.value.indexOf("\n", body.selectionEnd);
      if (lineEnd < 0) lineEnd = body.value.length;
      var count = body.value.slice(lineStart, lineEnd).split("\n").length;
      var firstIndex = body.value.slice(0, lineStart).split("\n").length - 1;
      var lines = body.value.split("\n");
      var oldCol = start - lineStart, oldPrefix = lessonPrefixLength(lines[firstIndex]);
      transform(lines, firstIndex, firstIndex + count);
      if (collapsed) {
        var newPrefix = lessonPrefixLength(lines[firstIndex] || "");
        commitLines(lines, firstIndex, newPrefix + Math.max(0, oldCol - oldPrefix));
        return;
      }
      body.value = renumberLessonText(lines.join("\n"));
      var after = body.value.split("\n");
      var from = after.slice(0, firstIndex).join("\n").length + (firstIndex > 0 ? 1 : 0);
      var selected = after.slice(firstIndex, firstIndex + count).join("\n");
      body.focus();
      body.setSelectionRange(from, from + selected.length);
    }

    function lessonStyleAbove(lines, index, indent) {
      for (var i = index - 1; i >= 0; i--) {
        if (lines[i].trim() === "") continue;
        var above = parseLessonItem(lines[i]);
        if (!above || above.indent < indent) return null;
        if (above.indent === indent) return above.kind === "ol" ? above.style : null;
      }
      return null;
    }

    // style: a list style, or "auto" (numbering that follows the level / the list above).
    // toggle: like Word's Bullets/Numbering buttons, clicking again on a list turns it off.
    function applyListStyle(style, toggle) {
      applyBlock(function (lines, from, to) {
        var kind = style === "bullet" ? "ul" : "ol";
        if (toggle) {
          var every = true, some = false;
          for (var t = from; t < to; t++) {
            if (lines[t].trim() === "") continue;
            some = true;
            var existingItem = parseLessonItem(lines[t]);
            if (!existingItem || existingItem.kind !== kind) { every = false; break; }
          }
          if (some && every) {
            for (var r = from; r < to; r++) if (lines[r].trim() !== "") lines[r] = parseLessonItem(lines[r]).text;
            return;
          }
        }
        var counters = {}, any = false;
        for (var i = from; i < to; i++) {
          if (lines[i].trim() === "") continue;
          var item = parseLessonItem(lines[i]);
          var indent = item ? item.indent : lines[i].replace(/\t/g, "  ").match(/^ */)[0].length;
          var text = item ? item.text : lines[i].trim().replace(/^#{1,3}\s+/, "");
          var useStyle = style === "auto" ? (lessonStyleAbove(lines, i, indent) || LESSON_LEVEL_STYLES[Math.min(3, Math.floor(indent / 2))]) : style;
          Object.keys(counters).forEach(function (key) { if (Number(key) > indent) delete counters[key]; });
          counters[indent] = (counters[indent] || 0) + 1;
          lines[i] = new Array(indent + 1).join(" ") + (useStyle === "bullet" ? "-" : lessonToken(useStyle, counters[indent]) + ".") + " " + text;
          any = true;
        }
        if (!any) lines[from] = (style === "bullet" ? "- " : lessonToken(style === "auto" ? "decimal" : style, 1) + ". ") + "List item";
      });
    }

    function shiftList(delta) {
      applyBlock(function (lines, from, to) {
        for (var i = from; i < to; i++) {
          var item = parseLessonItem(lines[i]);
          if (!item) continue;
          var indent = Math.max(0, Math.min(6, item.indent + delta));
          var style = item.style;
          if (item.kind === "ol") style = lessonStyleAbove(lines, i, indent) || LESSON_LEVEL_STYLES[Math.min(3, Math.floor(indent / 2))];
          lines[i] = new Array(indent + 1).join(" ") + (item.kind === "ul" ? "-" : lessonToken(style, 1) + ".") + " " + item.text;
        }
      });
    }

    [["Bold", "**", "**"], ["Italic", "*", "*"], ["Underline", "__", "__"]].forEach(function (item) {
      var button = el("button", "lesson-format-btn", item[0]);
      button.type = "button";
      button.addEventListener("click", function () {
        var start = body.selectionStart, end = body.selectionEnd;
        body.setRangeText(item[1] + (body.value.slice(start, end) || "text") + item[2], start, end, "select");
        body.focus();
      });
      formatBar.appendChild(button);
    });

    var headingButton = el("button", "lesson-format-btn", "Heading");
    headingButton.type = "button";
    headingButton.addEventListener("click", function () {
      applyBlock(function (lines, from, to) {
        var any = false;
        for (var i = from; i < to; i++) {
          if (lines[i].trim() === "") continue;
          var item = parseLessonItem(lines[i]);
          lines[i] = "## " + (item ? item.text : lines[i].trim().replace(/^#{1,3}\s+/, ""));
          any = true;
        }
        if (!any) lines[from] = "## Heading";
      });
    });
    formatBar.appendChild(headingButton);

    var bulletsButton = el("button", "lesson-format-btn", "\u2022 Bullets");
    bulletsButton.type = "button"; bulletsButton.title = "Turn bullets on or off for the selected lines";
    bulletsButton.addEventListener("click", function () { applyListStyle("bullet", true); });
    var numberingButton = el("button", "lesson-format-btn", "1. Numbering");
    numberingButton.type = "button"; numberingButton.title = "Turn numbering on or off for the selected lines";
    numberingButton.addEventListener("click", function () { applyListStyle("auto", true); });
    formatBar.appendChild(bulletsButton); formatBar.appendChild(numberingButton);

    var styleSelect = el("select", "lesson-format-btn lesson-format-select");
    styleSelect.setAttribute("aria-label", "List style");
    var placeholder = document.createElement("option"); placeholder.value = ""; placeholder.textContent = "List style\u2026";
    styleSelect.appendChild(placeholder);
    LESSON_LIST_STYLES.forEach(function (pair) {
      var option = document.createElement("option"); option.value = pair[0]; option.textContent = pair[1];
      styleSelect.appendChild(option);
    });
    styleSelect.addEventListener("change", function () {
      if (styleSelect.value) applyListStyle(styleSelect.value, false);
      styleSelect.value = "";
    });
    formatBar.appendChild(styleSelect);

    var indentButton = el("button", "lesson-format-btn", "Indent \u2192");
    indentButton.type = "button"; indentButton.title = "Make the selected list item a sub-topic";
    indentButton.addEventListener("click", function () { shiftList(2); });
    var outdentButton = el("button", "lesson-format-btn", "\u2190 Outdent");
    outdentButton.type = "button"; outdentButton.title = "Move the selected list item back up a level";
    outdentButton.addEventListener("click", function () { shiftList(-2); });
    formatBar.appendChild(indentButton); formatBar.appendChild(outdentButton);

    // Word-style keys: Enter continues the list, Enter on an empty item ends it (or goes up a level),
    // Tab / Shift+Tab indent and outdent, Backspace right after a marker removes the marker.
    body.addEventListener("keydown", function (event) {
      if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
      var value = body.value, pos = body.selectionStart;
      var lineStart = value.lastIndexOf("\n", pos - 1) + 1;
      var lineEndIndex = value.indexOf("\n", body.selectionEnd);
      if (lineEndIndex < 0) lineEndIndex = value.length;
      var lineIndex = value.slice(0, lineStart).split("\n").length - 1;
      var lines = value.split("\n");
      var line = lines[lineIndex] || "";
      var item = parseLessonItem(line);
      var collapsed = pos === body.selectionEnd;

      if (event.key === "Tab") {
        var touchesList = false;
        for (var i = lineIndex; i <= value.slice(0, lineEndIndex).split("\n").length - 1; i++) {
          if (parseLessonItem(lines[i] || "")) touchesList = true;
        }
        if (!touchesList) return;
        event.preventDefault();
        shiftList(event.shiftKey ? -2 : 2);
        return;
      }

      if (!item || !collapsed) return;
      var prefix = lessonPrefixLength(line), column = pos - lineStart;

      if (event.key === "Enter" && !event.shiftKey) {
        if (column < prefix) return;
        event.preventDefault();
        if (item.text.trim() === "") {
          if (item.indent > 0) {
            var newIndent = Math.max(0, item.indent - 2);
            var upStyle = item.kind === "ol" ? (lessonStyleAbove(lines, lineIndex, newIndent) || LESSON_LEVEL_STYLES[Math.min(3, Math.floor(newIndent / 2))]) : "bullet";
            lines[lineIndex] = new Array(newIndent + 1).join(" ") + (item.kind === "ul" ? "-" : lessonToken(upStyle, 1) + ".") + " ";
            commitLines(lines, lineIndex, "end");
          } else {
            lines[lineIndex] = "";
            commitLines(lines, lineIndex, "start");
          }
          return;
        }
        var before = line.slice(0, column), rest = line.slice(column);
        var nextMarker = item.kind === "ul" ? "-" : lessonToken(item.style, item.value + 1) + ".";
        lines[lineIndex] = before;
        lines.splice(lineIndex + 1, 0, new Array(item.indent + 1).join(" ") + nextMarker + " " + rest);
        commitLines(lines, lineIndex + 1, "marker");
        return;
      }

      if (event.key === "Backspace" && column === prefix) {
        event.preventDefault();
        lines[lineIndex] = item.text;
        commitLines(lines, lineIndex, "start");
      }
    });
    bodyLabel.appendChild(formatBar);
    bodyLabel.appendChild(body); form.appendChild(bodyLabel);
    var message = el("p", "lesson-form-message"); message.setAttribute("aria-live", "polite"); form.appendChild(message);
    var actions = el("div", "lesson-form-actions");
    var cancel = el("button", "lesson-action-btn", "Cancel"); cancel.type = "button"; cancel.setAttribute("data-lesson-action", existing ? "reader" : (lessonPageState.category ? "category" : "home"));
    var save = el("button", "lesson-action-btn primary", "Save lesson"); save.type = "submit";
    actions.appendChild(cancel); actions.appendChild(save); form.appendChild(actions);
    lessonContentEl.appendChild(form);
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      if (!canEdit() || !db) { message.textContent = "Sign in as an editor and connect to the internet to save lessons."; return; }
      save.disabled = true; message.textContent = "Saving…";
      var selectedCategory = category.value;
      var current = existing || { id: "lesson-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), order: 0 };
      var lesson = { id: current.id, title: title.value.trim(), body: body.value.trim(), category: selectedCategory, sort_order: 0 };
      // Put the lesson at the chosen position and renumber the rest 1..n.
      var others = lessonsInCategory(selectedCategory).filter(function (item) { return item.id !== current.id; })
        .sort(function (a, b) { return a.order - b.order; });
      var wanted = parseInt(position.value, 10);
      if (isNaN(wanted)) wanted = others.length + 1;
      wanted = Math.max(1, Math.min(others.length + 1, wanted));
      var ordered = others.slice();
      ordered.splice(wanted - 1, 0, { id: lesson.id });
      var rows = [];
      ordered.forEach(function (item, i) {
        var n = i + 1;
        if (item.id === lesson.id) { lesson.sort_order = n; rows.push(lesson); }
        else if (item.order !== n) rows.push({ id: item.id, title: item.title, body: item.body, category: item.category, sort_order: n });
      });
      db.from("biblical_lessons").upsert(rows, { onConflict: "id" }).then(function (res) {
        if (res.error) throw res.error;
        rows.forEach(function (row) {
          var normalized = normalizeLesson(row);
          var index = BIBLICAL_LESSONS.findIndex(function (item) { return item.id === normalized.id; });
          if (index < 0) BIBLICAL_LESSONS.push(normalized); else BIBLICAL_LESSONS[index] = normalized;
        });
        var normalized = normalizeLesson(lesson);
        BIBLICAL_LESSONS.sort(function (a, b) { return a.order - b.order; });
        cacheLessons();
        lessonPageState.category = selectedCategory; lessonPageState.lessonId = normalized.id; lessonPageState.view = "reader";
        renderBiblicalLessons();
      }).catch(function () { save.disabled = false; message.textContent = "Could not save. Check your connection and editor permissions, then try again."; });
    });
  }

  lessonsPageEl.addEventListener("click", function (event) {
    var editButton = event.target.closest("[data-lesson-edit]");
    if (editButton) {
      lessonPageState.editId = editButton.getAttribute("data-lesson-edit") === "new" ? "" : editButton.getAttribute("data-lesson-edit");
      lessonPageState.view = "form"; renderBiblicalLessons(); return;
    }
    var deleteButton = event.target.closest("[data-lesson-delete]");
    if (deleteButton) {
      var deleteId = deleteButton.getAttribute("data-lesson-delete");
      var deleting = BIBLICAL_LESSONS.find(function (item) { return item.id === deleteId; });
      if (!canEdit() || !deleting || !window.confirm("Delete ‘" + deleting.title + "’? This cannot be undone.")) return;
      if (!db) { window.alert("Connect to the internet to delete lessons."); return; }
      db.from("biblical_lessons").delete().eq("id", deleteId).then(function (res) {
        if (res.error) throw res.error;
        BIBLICAL_LESSONS = BIBLICAL_LESSONS.filter(function (item) { return item.id !== deleteId; });
        markLessonDeleted(deleteId);
        cacheLessons(); lessonPageState.view = "reader";
        lessonPageState.lessonId = lessonsInCategory("Discipleship Lessons")[0] ? lessonsInCategory("Discipleship Lessons")[0].id : "";
        renderBiblicalLessons();
      }).catch(function () { window.alert("Could not delete the lesson. Check your connection and editor permissions."); });
      return;
    }
    var categoryButton = event.target.closest("[data-lesson-category]");
    if (categoryButton) {
      lessonPageState.category = categoryButton.getAttribute("data-lesson-category");
      lessonPageState.query = "";
      lessonPageState.view = "category";
      renderBiblicalLessons();
      return;
    }
    var openButton = event.target.closest("[data-open-lesson]");
    if (openButton) {
      lessonPageState.lessonId = openButton.getAttribute("data-open-lesson");
      lessonPageState.view = "reader";
      renderBiblicalLessons();
      return;
    }
    var neighbor = event.target.closest("[data-lesson-neighbor]");
    if (neighbor && neighbor.getAttribute("data-lesson-neighbor")) {
      lessonPageState.lessonId = neighbor.getAttribute("data-lesson-neighbor");
      renderBiblicalLessons();
      return;
    }
    var action = event.target.closest("[data-lesson-action]");
    if (action) {
      if (action.getAttribute("data-lesson-action") === "home") lessonPageState.view = "home";
      else if (action.getAttribute("data-lesson-action") === "reader") lessonPageState.view = "reader";
      else { lessonPageState.view = "category"; lessonPageState.query = ""; }
      renderBiblicalLessons();
    }
  });
  function renderSongsTab() {
    var query = (document.getElementById("searchInput").value || "").toLowerCase().trim();
    songListEl.innerHTML = "";
    var filtered = state.songs.filter(function (s) {
      if (!query) return true;
      return (s.title || "").toLowerCase().indexOf(query) !== -1 ||
             (s.artist || "").toLowerCase().indexOf(query) !== -1;
    });

    if (filtered.length === 0) {
      var empty = el("div", "empty-list",
        state.songs.length === 0
          ? (canEdit() ? "No hymns yet. Add your first one to start the book." : "No hymns yet.")
          : "Nothing matches that search.");
      songListEl.appendChild(empty);
      return;
    }

    filtered.forEach(function (song) {
      var btn = el("button", "song-card" + (song.id === state.activeId ? " active" : ""));
      btn.appendChild(el("div", "t", song.title || "Untitled"));
      if (song.artist) btn.appendChild(el("div", "a", song.artist));
      btn.addEventListener("click", function () {
        selectSong(song.id);
        closeDrawer();
      });
      songListEl.appendChild(btn);
    });
  }

  function selectSong(id) {
    state.activeId = id;
    state.mode = "view";
    state.transpose = 0;
    state.confirmDeleteId = null;
    renderAll();
  }

  function getActiveSong() {
    return state.songs.find(function (s) { return s.id === state.activeId; }) || null;
  }

  function renderStage() {
    stageEl.innerHTML = "";
    document.documentElement.style.setProperty("--lyric-size", state.fontSize + "px");

    if (state.mode === "edit") {
      stageEl.classList.remove("wide");
      renderEditor();
      return;
    }

    var song = getActiveSong();
    stageEl.classList.toggle("wide", !!song);
    if (!song) {
      renderPlaceholder();
      return;
    }

    // Header
    var head = el("div", "song-head");
    head.appendChild(el("h1", "song-title", song.title || "Untitled"));
    if (song.artist) head.appendChild(el("div", "song-artist", song.artist));
    stageEl.appendChild(head);

    if (song.key || song.capo) {
      var tagRow = el("div", "tag-row");
      if (song.key) {
        var t1 = el("span", "tag");
        t1.appendChild(document.createTextNode("Key "));
        t1.appendChild(el("b", null, effectiveKeyLabel(song.key)));
        tagRow.appendChild(t1);
      }
      if (song.capo) {
        var t2 = el("span", "tag");
        t2.appendChild(document.createTextNode("Capo "));
        t2.appendChild(el("b", null, song.capo));
        tagRow.appendChild(t2);
      }
      stageEl.appendChild(tagRow);
    }

    // Prev / next when browsing a list
    var navList = state.activeListId ? getList(state.activeListId) : null;
    if (navList) {
      var navIds = listSongIds(navList);
      var navPos = navIds.indexOf(song.id);
      if (navPos !== -1) {
        var nav = el("div", "list-nav");
        nav.appendChild(el("span", null, (navList.name || "List") + " \u2014 " + (navPos + 1) + " of " + navIds.length));
        var prevBtn = el("button", "step-btn", "\u2039 Prev");
        prevBtn.disabled = navPos === 0;
        prevBtn.addEventListener("click", function () { selectSong(navIds[navPos - 1]); });
        var nextBtn = el("button", "step-btn", "Next \u203a");
        nextBtn.disabled = navPos === navIds.length - 1;
        nextBtn.addEventListener("click", function () { selectSong(navIds[navPos + 1]); });
        nav.appendChild(prevBtn);
        nav.appendChild(nextBtn);
        stageEl.appendChild(nav);
      }
    }

    // Toolbar
    var toolbar = el("div", "toolbar");

    var viewGroup = el("div", "tool-group");
    viewGroup.appendChild(el("span", "tool-label", "View"));
    var seg = el("div", "seg");
    var withChordsBtn = el("button", state.showChords ? "active" : "", "Chords");
    withChordsBtn.setAttribute("aria-pressed", state.showChords ? "true" : "false");
    withChordsBtn.addEventListener("click", function () {
      state.showChords = true;
      savePrefs();
      renderStage();
    });
    var lyricsOnlyBtn = el("button", state.showChords ? "" : "active", "Lyrics only");
    lyricsOnlyBtn.setAttribute("aria-pressed", state.showChords ? "false" : "true");
    lyricsOnlyBtn.addEventListener("click", function () {
      state.showChords = false;
      savePrefs();
      renderStage();
    });
    seg.appendChild(withChordsBtn);
    seg.appendChild(lyricsOnlyBtn);
    viewGroup.appendChild(seg);
    toolbar.appendChild(viewGroup);

    var transposeGroup = el("div", "tool-group");
    transposeGroup.appendChild(el("span", "tool-label", "Transpose"));
    var minusBtn = el("button", "step-btn", "\u2212");
    minusBtn.setAttribute("aria-label", "Transpose down a semitone");
    minusBtn.addEventListener("click", function () { state.transpose--; renderStage(); });
    var readout = el("span", "step-readout", (state.transpose > 0 ? "+" : "") + state.transpose);
    var plusBtn = el("button", "step-btn", "+");
    plusBtn.setAttribute("aria-label", "Transpose up a semitone");
    plusBtn.addEventListener("click", function () { state.transpose++; renderStage(); });
    transposeGroup.appendChild(minusBtn);
    transposeGroup.appendChild(readout);
    transposeGroup.appendChild(plusBtn);
    if (state.showChords) toolbar.appendChild(transposeGroup);

    var fontGroup = el("div", "tool-group");
    fontGroup.appendChild(el("span", "tool-label", "Text size"));
    var smallerBtn = el("button", "step-btn", "A\u2212");
    smallerBtn.setAttribute("aria-label", "Decrease text size");
    smallerBtn.addEventListener("click", function () {
      state.fontSize = Math.max(12, state.fontSize - 1);
      savePrefs();
      renderStage();
    });
    var biggerBtn = el("button", "step-btn", "A+");
    biggerBtn.setAttribute("aria-label", "Increase text size");
    biggerBtn.addEventListener("click", function () {
      state.fontSize = Math.min(28, state.fontSize + 1);
      savePrefs();
      renderStage();
    });
    fontGroup.appendChild(smallerBtn);
    fontGroup.appendChild(biggerBtn);
    toolbar.appendChild(fontGroup);

    toolbar.appendChild(el("div", "toolbar-spacer"));

    var presentBtn = el("button", "text-btn", "Present");
    presentBtn.setAttribute("aria-label", "Start slide show");
    presentBtn.addEventListener("click", function () {
      var inList = navList && navList.songIds.indexOf(song.id) !== -1;
      startSlideshow(inList ? listSongIds(navList) : [song.id], song.id);
    });
    toolbar.appendChild(presentBtn);

    var addToListBtn = el("button", "text-btn", "Add to list");
    addToListBtn.addEventListener("click", function () { openListModal(song.id); });
    toolbar.appendChild(addToListBtn);

    if (canEdit()) {
    var editBtn = el("button", "text-btn", "Edit");
    editBtn.addEventListener("click", function () {
      state.mode = "edit";
      state.editingDraft = shallowCopy(song);
      renderStage();
    });
    toolbar.appendChild(editBtn);

    if (state.confirmDeleteId === song.id) {
      var confirmRow = el("span", "confirm-row");
      confirmRow.appendChild(document.createTextNode("Delete this hymn?"));
      var yesBtn = el("button", "text-btn danger", "Yes, delete");
      yesBtn.addEventListener("click", function () { deleteSong(song.id); });
      var noBtn = el("button", "text-btn", "Cancel");
      noBtn.addEventListener("click", function () { state.confirmDeleteId = null; renderStage(); });
      confirmRow.appendChild(yesBtn);
      confirmRow.appendChild(noBtn);
      toolbar.appendChild(confirmRow);
    } else {
      var deleteBtn = el("button", "text-btn danger", "Delete");
      deleteBtn.addEventListener("click", function () {
        state.confirmDeleteId = song.id;
        renderStage();
      });
      toolbar.appendChild(deleteBtn);
    }
    }

    stageEl.appendChild(toolbar);

    // Chart
    var chart = el("div", "chart cols" + (state.showChords ? "" : " lyrics-only"));
    var lines = (song.body || "").split("\n");
    // Each verse is wrapped in its own block so verses can sit side by side
    // when the hymn list is hidden and there is room.
    var verse = null, startNew = true;
    function currentVerse() {
      if (!verse || startNew) { verse = el("div", "verse"); chart.appendChild(verse); startNew = false; }
      return verse;
    }
    lines.forEach(function (raw) {
      var trimmed = raw.trim();
      if (trimmed.charAt(0) === "#") {
        startNew = true;
        currentVerse().appendChild(el("div", "section-label", trimmed.replace(/^#+\s*/, "")));
        return;
      }
      if (trimmed === "") {
        if (verse && !startNew) { verse.appendChild(el("div", "blank-line")); startNew = true; }
        return;
      }
      var built = buildLine(raw, state.transpose);
      if (!state.showChords && built.lyric.trim() === "") return; // chord-only line (intro, solo)
      var lineWrap = el("div", "line");
      if (state.showChords && built.hasChords) {
        var chordRow = el("div", "chord-row");
        built.segments.forEach(function (seg) {
          if (seg.gap > 0) chordRow.appendChild(document.createTextNode(" ".repeat(seg.gap)));
          var tag = document.createElement("button");
          tag.type = "button";
          tag.className = "chord-tag";
          tag.textContent = seg.chord;
          tag.setAttribute("aria-label", "Show diagram for " + seg.chord);
          tag.addEventListener("click", function () { openChordModal(seg.chord); });
          chordRow.appendChild(tag);
          chordRow.appendChild(document.createTextNode(" "));
        });
        lineWrap.appendChild(chordRow);
      }
      lineWrap.appendChild(el("div", "lyric-row", built.lyric));
      currentVerse().appendChild(lineWrap);
    });
    stageEl.appendChild(chart);
  }

  function effectiveKeyLabel(key) {
    if (!state.transpose) return key;
    // key may be like "G" or "Dm"
    var m = key.match(/^([A-G][#b]?)(.*)$/);
    if (!m) return key;
    return transposeNote(m[1], state.transpose) + m[2] + " (from " + key + ")";
  }

  function renderPlaceholder() {
    var wrap = el("div", "placeholder");

    if (state.loading) {
      wrap.appendChild(el("div", "glyph", "\u266A"));
      wrap.appendChild(el("div", null, "Loading the hymns\u2026"));
      wrap.appendChild(el("p", null, "Fetching the shared list \u2014 this only takes a moment."));
      stageEl.appendChild(wrap);
      return;
    }

    if (state.loadError) {
      wrap.appendChild(el("div", "glyph", "\u266A"));
      wrap.appendChild(el("div", null, "Couldn't reach the shared hymn list"));
      wrap.appendChild(el("p", null,
        state.loadError === "no-client"
          ? "The shared backend isn't set up on this copy of the app."
          : "Check your connection and try again."));
      if (state.loadError === "fetch-failed") {
        var retryBtn = el("button", null, "Try again");
        retryBtn.addEventListener("click", function () {
          state.loading = true;
          renderAll();
          fetchAndSetSongs();
        });
        wrap.appendChild(retryBtn);
      }
      stageEl.appendChild(wrap);
      return;
    }

    wrap.appendChild(el("div", "glyph", "\u266A"));
    wrap.appendChild(el("div", null, state.songs.length ? "Pick a hymn from the list" : "No hymns yet"));
    wrap.appendChild(el("p", null,
      state.songs.length
        ? (canEdit() ? "Choose a title on the left to see its chords, or add a new one." : "Choose a title on the left to see its chords and lyrics.")
        : (canEdit() ? "Add your first hymn with lyrics and chords — you can transpose and resize it any time." : "Editors can sign in to add hymns.")));
    if (canEdit()) {
      var addBtn = el("button", null, "+ New hymn");
      addBtn.addEventListener("click", startNewSong);
      wrap.appendChild(addBtn);
    }
    stageEl.appendChild(wrap);
  }

  function shallowCopy(song) {
    return {
      id: song.id, title: song.title, artist: song.artist,
      key: song.key, capo: song.capo, body: song.body
    };
  }

  function renderEditor() {
    var draft = state.editingDraft;
    var isNew = !state.songs.some(function (s) { return s.id === draft.id; });

    var fields = el("div", "editor-fields");

    var titleField = el("div", "field full");
    titleField.appendChild(el("label", null, "Title"));
    var titleInput = document.createElement("input");
    titleInput.type = "text";
    titleInput.value = draft.title || "";
    titleInput.placeholder = "Hymn title";
    titleInput.addEventListener("input", function () { draft.title = titleInput.value; });
    titleField.appendChild(titleInput);
    fields.appendChild(titleField);

    var artistField = el("div", "field full");
    artistField.appendChild(el("label", null, "Author or composer"));
    var artistInput = document.createElement("input");
    artistInput.type = "text";
    artistInput.value = draft.artist || "";
    artistInput.placeholder = "Author or composer";
    artistInput.addEventListener("input", function () { draft.artist = artistInput.value; });
    artistField.appendChild(artistInput);
    fields.appendChild(artistField);

    var keyField = el("div", "field");
    keyField.appendChild(el("label", null, "Key"));
    var keyInput = document.createElement("input");
    keyInput.type = "text";
    keyInput.value = draft.key || "";
    keyInput.placeholder = "e.g. G, Dm";
    keyInput.addEventListener("input", function () { draft.key = keyInput.value; });
    keyField.appendChild(keyInput);
    fields.appendChild(keyField);

    var capoField = el("div", "field");
    capoField.appendChild(el("label", null, "Capo"));
    var capoInput = document.createElement("input");
    capoInput.type = "text";
    capoInput.value = draft.capo || "";
    capoInput.placeholder = "e.g. 2nd fret";
    capoInput.addEventListener("input", function () { draft.capo = capoInput.value; });
    capoField.appendChild(capoInput);
    fields.appendChild(capoField);

    stageEl.appendChild(fields);

    var help = el("div", "editor-help");
    help.appendChild(document.createTextNode("Put chords in brackets right before the syllable they fall on, like "));
    help.appendChild(el("code", null, "[G]Amazing grace"));
    help.appendChild(document.createTextNode(". Start a line with "));
    help.appendChild(el("code", null, "#"));
    help.appendChild(document.createTextNode(" to mark a section, like "));
    help.appendChild(el("code", null, "# Chorus"));
    help.appendChild(document.createTextNode(". Leave a line blank between verses."));
    stageEl.appendChild(help);

    var textarea = document.createElement("textarea");
    textarea.className = "body-textarea";
    textarea.value = draft.body || "";
    textarea.placeholder = "# Verse 1\n[G]Amazing grace, how [C]sweet the [G]sound\u2026";
    textarea.spellcheck = false;
    textarea.addEventListener("input", function () { draft.body = textarea.value; });
    stageEl.appendChild(textarea);

    var actions = el("div", "editor-actions");
    var cancelBtn = el("button", "btn", "Cancel");
    cancelBtn.addEventListener("click", function () {
      state.mode = "view";
      state.editingDraft = null;
      if (isNew) state.activeId = state.activeId; // no-op, nothing was saved
      renderAll();
    });
    var saveBtn = el("button", "btn primary", isNew ? "Add hymn" : "Save changes");
    saveBtn.addEventListener("click", function () {
      var title = (draft.title || "").trim();
      if (!title) {
        titleInput.focus();
        return;
      }
      draft.title = title;
      if (isNew) {
        state.songs.push(draft);
      } else {
        var idx = state.songs.findIndex(function (s) { return s.id === draft.id; });
        if (idx !== -1) state.songs[idx] = draft;
      }
      upsertSongRemote(draft);
      state.activeId = draft.id;
      state.mode = "view";
      state.transpose = 0;
      state.editingDraft = null;
      renderAll();
    });
    actions.appendChild(cancelBtn);
    actions.appendChild(saveBtn);
    stageEl.appendChild(actions);
  }

  function startNewSong() {
    if (!canEdit()) return;
    state.mode = "edit";
    state.editingDraft = {
      id: "song-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7),
      title: "", artist: "", key: "", capo: "", body: ""
    };
    renderAll();
  }

  function deleteSong(id) {
    state.songs = state.songs.filter(function (s) { return s.id !== id; });
    deleteSongRemote(id);
    if (state.activeId === id) {
      state.activeId = null;
      state.mode = "view";
    }
    state.confirmDeleteId = null;
    renderAll();
  }

  function renderAll() {
    renderSongList();
    renderStage();
    renderSyncStatus();
    renderAuthRow();
  }

  // 10. PERSONAL HYMN LISTS

  function loadLists() {
    try {
      var raw = window.localStorage.getItem(LISTS_KEY);
      var parsed = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(function (l) { return l && l.id && Array.isArray(l.songIds); });
    } catch (e) { return []; }
  }

  function saveLists() {
    try { window.localStorage.setItem(LISTS_KEY, JSON.stringify(state.lists)); } catch (e) {}
  }

  function getList(id) {
    return state.lists.find(function (l) { return l.id === id; }) || null;
  }

  function songExists(id) {
    return state.songs.some(function (s) { return s.id === id; });
  }

  function listSongIds(list) {
    return list.songIds.filter(songExists);
  }

  function createList(name) {
    var list = {
      id: "list-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7),
      name: name,
      songIds: []
    };
    state.lists.push(list);
    saveLists();
    return list;
  }

  function toggleSongInList(listId, songId) {
    var list = getList(listId);
    if (!list) return;
    var i = list.songIds.indexOf(songId);
    if (i === -1) list.songIds.push(songId); else list.songIds.splice(i, 1);
    saveLists();
  }

  function moveSongInList(listId, songId, delta) {
    var list = getList(listId);
    if (!list) return;
    var ids = listSongIds(list);
    var i = ids.indexOf(songId);
    var j = i + delta;
    if (i === -1 || j < 0 || j >= ids.length) return;
    var tmp = ids[i]; ids[i] = ids[j]; ids[j] = tmp;
    list.songIds = ids;
    saveLists();
  }

  function deleteList(listId) {
    state.lists = state.lists.filter(function (l) { return l.id !== listId; });
    if (state.activeListId === listId) state.activeListId = null;
    state.confirmDeleteListId = null;
    saveLists();
  }

  function syncSidebarChrome() {
    var page = document.getElementById("app").getAttribute("data-current-page") || "home";
    var isHymns = page === "hymns";
    var isLessons = page === "lessons";
    var isLibrary = isHymns || isLessons;
    var inLists = isHymns && state.sidebarTab === "lists";
    document.getElementById("sidebarTabs").style.display = isLibrary ? "" : "none";
    document.getElementById("tabLists").style.display = isHymns ? "" : "none";
    document.getElementById("tabSongs").textContent = isLessons ? "Lessons" : "Hymns";
    document.getElementById("tabSongs").className = inLists ? "" : "active";
    document.getElementById("tabLists").className = inLists ? "active" : "";
    document.getElementById("searchRow").style.display = isLibrary && !inLists ? "" : "none";
    document.getElementById("searchInput").placeholder = isLessons ? "Search lesson titles" : "Search hymns or writers";
    document.getElementById("newSongBtn").textContent = isLessons ? "+ New lesson" : "+ New hymn";
    document.getElementById("newSongBtn").style.display = isLibrary && !inLists && canEdit() ? "" : "none";
    document.getElementById("newListBtn").style.display = (isHymns && inLists && !state.activeListId) ? "" : "none";
    var contextTitle = document.getElementById("sidebarContextTitle");
    contextTitle.hidden = isLibrary;
    contextTitle.textContent = page === "soul-winning" ? "Mga bahin sa giya" : "Explore";
  }

  function renderSongList() {
    syncSidebarChrome();
    var page = document.getElementById("app").getAttribute("data-current-page") || "home";
    if (page === "lessons") renderLessonSidebar();
    else if (page === "home") renderHomeSidebar();
    else if (page === "soul-winning") renderSoulWinningSidebar();
    else if (state.sidebarTab === "lists") renderListsTab(); else renderSongsTab();
  }

  function renderHomeSidebar() {
    songListEl.innerHTML = "";
    [
      { page: "home", title: "Home" },
      { page: "hymns", title: "Hymns" },
      { page: "lessons", title: "Discipleship Lessons" },
      { page: "soul-winning", title: "Soul Winning Guide" }
    ].forEach(function (item) {
      var button = el("button", "song-card" + (item.page === "home" ? " active" : ""));
      button.type = "button";
      button.appendChild(el("div", "t", item.title));
      button.addEventListener("click", function () { showSection(item.page); });
      songListEl.appendChild(button);
    });
  }

  function renderSoulWinningSidebar() {
    songListEl.innerHTML = "";
    [
      { id: "soul-preparation", title: "Pagsugod" },
      { id: "soul-gospel", title: "Dalan sa Roma" },
      { id: "soul-response", title: "Pagtubag" },
      { id: "soul-followup", title: "Pag atiman" }
    ].forEach(function (item) {
      var button = el("button", "song-card sidebar-section-link");
      button.type = "button";
      button.appendChild(el("div", "t", item.title));
      button.addEventListener("click", function () {
        var section = document.getElementById(item.id);
        closeDrawer();
        if (!section) return;

        // Scroll the app's main pane explicitly after the mobile drawer closes.
        // scrollIntoView can target the wrong scroll container on some phones.
        var main = document.getElementById("main");
        var topbar = main.querySelector(".topbar");
        var isMobile = window.matchMedia("(max-width: 760px)").matches;
        var delay = isMobile ? 220 : 0;
        window.setTimeout(function () {
          var sectionTop = section.getBoundingClientRect().top - main.getBoundingClientRect().top;
          var headerHeight = topbar ? topbar.getBoundingClientRect().height : 0;
          var targetTop = Math.max(0, main.scrollTop + sectionTop - headerHeight - 12);
          var behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
          main.scrollTo({ top: targetTop, behavior: behavior });
        }, delay);
      });
      songListEl.appendChild(button);
    });
  }

  function renderListsTab() {
    songListEl.innerHTML = "";

    if (!state.activeListId) {
      if (state.lists.length === 0) {
        songListEl.appendChild(el("div", "empty-list",
          "No lists yet. Make one for a gig, a service, or a practice session, then add hymns to it from any hymn."));
        return;
      }
      state.lists.forEach(function (list) {
        var btn = el("button", "song-card");
        btn.appendChild(el("div", "t", list.name || "Untitled list"));
        var n = listSongIds(list).length;
        btn.appendChild(el("div", "a", n + (n === 1 ? " hymn" : " hymns")));
        btn.addEventListener("click", function () {
          state.activeListId = list.id;
          state.confirmDeleteListId = null;
          renderSongList();
        });
        songListEl.appendChild(btn);
      });
      return;
    }

    var list = getList(state.activeListId);
    if (!list) { state.activeListId = null; renderSongList(); return; }

    var head = el("div", "list-head");
    var back = el("button", "text-btn", "\u2039 All lists");
    back.style.alignSelf = "flex-start";
    back.addEventListener("click", function () {
      state.activeListId = null;
      state.confirmDeleteListId = null;
      renderSongList();
      renderStage();
    });
    head.appendChild(back);
    var nameInput = document.createElement("input");
    nameInput.type = "text";
    nameInput.className = "list-name-input";
    nameInput.value = list.name || "";
    nameInput.setAttribute("aria-label", "List name");
    nameInput.addEventListener("change", function () {
      var v = nameInput.value.trim();
      list.name = v || "Untitled list";
      saveLists();
    });
    head.appendChild(nameInput);
    var presentIds = listSongIds(list);
    if (presentIds.length > 0) {
      var presentList = el("button", "btn primary", "\u25B6\uFE0E Play all");
      presentList.addEventListener("click", function () {
        startSlideshow(presentIds, presentIds[0]);
        closeDrawer();
      });
      head.appendChild(presentList);
    }
    songListEl.appendChild(head);

    var ids = listSongIds(list);
    if (ids.length === 0) {
      songListEl.appendChild(el("div", "empty-list",
        "This list is empty. Open a hymn from the Hymns tab and tap \u201cAdd to list\u201d."));
    }
    ids.forEach(function (id, idx) {
      var song = state.songs.find(function (s) { return s.id === id; });
      var row = el("div", "list-row");
      var btn = el("button", "song-card" + (id === state.activeId ? " active" : ""));
      btn.appendChild(el("div", "t", (idx + 1) + ". " + (song.title || "Untitled")));
      if (song.artist) btn.appendChild(el("div", "a", song.artist));
      btn.addEventListener("click", function () { selectSong(id); closeDrawer(); });
      row.appendChild(btn);

      var tools = el("div", "row-tools");
      var up = el("button", null, "\u2191");
      up.setAttribute("aria-label", "Move up");
      up.disabled = idx === 0;
      up.addEventListener("click", function () { moveSongInList(list.id, id, -1); renderSongList(); renderStage(); });
      var down = el("button", null, "\u2193");
      down.setAttribute("aria-label", "Move down");
      down.disabled = idx === ids.length - 1;
      down.addEventListener("click", function () { moveSongInList(list.id, id, 1); renderSongList(); renderStage(); });
      var rm = el("button", null, "\u00d7");
      rm.setAttribute("aria-label", "Remove from list");
      rm.addEventListener("click", function () { toggleSongInList(list.id, id); renderSongList(); renderStage(); });
      tools.appendChild(up); tools.appendChild(down); tools.appendChild(rm);
      row.appendChild(tools);
      songListEl.appendChild(row);
    });

    var foot = el("div", "list-foot");
    if (state.confirmDeleteListId === list.id) {
      var cr = el("span", "confirm-row");
      cr.appendChild(document.createTextNode("Delete this list?"));
      var yes = el("button", "text-btn danger", "Yes, delete");
      yes.addEventListener("click", function () { deleteList(list.id); renderSongList(); renderStage(); });
      var no = el("button", "text-btn", "Cancel");
      no.addEventListener("click", function () { state.confirmDeleteListId = null; renderSongList(); });
      cr.appendChild(yes); cr.appendChild(no);
      foot.appendChild(cr);
    } else {
      var del = el("button", "text-btn danger", "Delete list");
      del.addEventListener("click", function () { state.confirmDeleteListId = list.id; renderSongList(); });
      foot.appendChild(del);
    }
    songListEl.appendChild(foot);
  }

  // "Add to list" panel opened from a song

  var listModalScrim = document.getElementById("listModalScrim");
  var listModalBody = document.getElementById("listModalBody");

  function openListModal(songId) {
    state.listModalSongId = songId;
    renderListModal();
    listModalScrim.classList.add("open");
  }

  function closeListModal() {
    listModalScrim.classList.remove("open");
    state.listModalSongId = null;
    renderAll();
  }

  function renderListModal() {
    var songId = state.listModalSongId;
    listModalBody.innerHTML = "";

    if (state.lists.length === 0) {
      listModalBody.appendChild(el("div", "diagram-note",
        "You don't have any lists yet. Name your first one below and this hymn goes straight in."));
    }
    state.lists.forEach(function (list) {
      var row = el("label", "check-row");
      var box = document.createElement("input");
      box.type = "checkbox";
      box.checked = list.songIds.indexOf(songId) !== -1;
      box.addEventListener("change", function () {
        toggleSongInList(list.id, songId);
        renderSongList();
      });
      row.appendChild(box);
      row.appendChild(el("span", null, list.name || "Untitled list"));
      listModalBody.appendChild(row);
    });

    var newRow = el("div", "new-list-row");
    var input = document.createElement("input");
    input.type = "text";
    input.placeholder = "New list name";
    input.setAttribute("aria-label", "New list name");
    var add = el("button", "btn primary", "Create");
    function submit() {
      var name = input.value.trim();
      if (!name) { input.focus(); return; }
      var list = createList(name);
      toggleSongInList(list.id, songId);
      renderListModal();
      renderSongList();
    }
    add.addEventListener("click", submit);
    input.addEventListener("keydown", function (e) { if (e.key === "Enter") submit(); });
    newRow.appendChild(input);
    newRow.appendChild(add);
    listModalBody.appendChild(newRow);
  }

  document.getElementById("listModalClose").addEventListener("click", closeListModal);
  listModalScrim.addEventListener("click", function (e) {
    if (e.target === listModalScrim) closeListModal();
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && listModalScrim.classList.contains("open")) closeListModal();
  });

  // sidebar tabs + new list

  document.getElementById("tabSongs").addEventListener("click", function () {
    state.sidebarTab = "songs";
    renderSongList();
  });
  document.getElementById("tabLists").addEventListener("click", function () {
    state.sidebarTab = "lists";
    renderSongList();
  });
  document.getElementById("newListBtn").addEventListener("click", function () {
    var list = createList("List " + (state.lists.length + 1));
    state.activeListId = list.id;
    renderSongList();
    var input = songListEl.querySelector(".list-name-input");
    if (input) { input.focus(); input.select(); }
  });

  // 11. SLIDESHOW AND PRESENTATION CONTROLS

  var slideshowEl = document.getElementById("slideshow");
  var slStage = document.getElementById("slStage");
  var slidesOpen = false;
  var deck = [];
  var deckSongOrder = [];
  var cur = 0;
  var slideChords = false;
  var idleTimer = null;
  var wakeLock = null;
  var touchX = null, touchY = null, lastSwipe = 0;
  var orientationLocked = false;
  var slideRotated = false;

  // A song becomes: a title slide, then one slide per section. A section
  // starts at a "# Label" line and ends at the next label or a blank line.
  function buildSlidesForSong(song, transposeBy) {
    var title = song.title || "Untitled";
    var slides = [{ kind: "title", songId: song.id, title: title, artist: song.artist || "", hasLyrics: true }];
    var label = "";
    var block = [];
    function flush() {
      if (block.length) {
        slides.push({
          kind: "verse", songId: song.id, title: title, label: label, lines: block, transpose: transposeBy,
          hasLyrics: block.some(function (l) { return buildLine(l, 0).lyric.trim() !== ""; })
        });
      }
      block = [];
      label = "";
    }
    (song.body || "").split("\n").forEach(function (raw) {
      var t = raw.trim();
      if (t.charAt(0) === "#") { flush(); label = t.replace(/^#+\s*/, ""); return; }
      if (t === "") { if (block.length) flush(); return; }
      block.push(raw);
    });
    flush();
    return slides;
  }

  function visibleIndices() {
    var out = [];
    deck.forEach(function (s, i) { if (slideChords || s.hasLyrics) out.push(i); });
    return out;
  }

  function startSlideshow(songIds, startSongId) {
    var built = [];
    var order = [];
    var startIndex = 0;
    songIds.forEach(function (id) {
      var song = state.songs.find(function (s) { return s.id === id; });
      if (!song) return;
      order.push(id);
      if (id === startSongId) startIndex = built.length;
      built = built.concat(buildSlidesForSong(song, id === state.activeId ? state.transpose : 0));
    });
    if (built.length === 0) return;
    deck = built;
    deckSongOrder = order;
    cur = startIndex;
    slidesOpen = true;
    slideshowEl.classList.remove("blank");
    slideshowEl.classList.add("open");
    try { history.pushState({ songbookSlides: true }, ""); } catch (e) {}
    enterLandscape();
    requestWake();
    slideshowEl.focus();
    updateRotation();
    renderSlide();
    wakeControls();
  }

  // Landscape: Android Chrome can lock the screen to landscape once the
  // page is fullscreen (or installed). Where that isn't allowed (iPhone,
  // some browsers), updateRotation() turns the slides sideways instead
  // while the phone is held upright.
  function lockLandscape() {
    try {
      if (window.screen && screen.orientation && screen.orientation.lock) {
        return screen.orientation.lock("landscape").then(
          function () { orientationLocked = true; },
          function () { orientationLocked = false; }
        );
      }
    } catch (e) {}
    orientationLocked = false;
    return Promise.resolve();
  }

  function enterLandscape() {
    var fs = null;
    try { if (slideshowEl.requestFullscreen) fs = slideshowEl.requestFullscreen(); } catch (e) {}
    Promise.resolve(fs)
      .then(lockLandscape, lockLandscape)
      .then(updateRotation);
  }

  function leaveLandscape() {
    try { if (window.screen && screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (e) {}
    orientationLocked = false;
    slideRotated = false;
    slideshowEl.classList.remove("rotated");
  }

  function updateRotation() {
    var coarse = false;
    try { coarse = !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches); } catch (e) {}
    var want = slidesOpen && !orientationLocked && coarse && window.innerHeight > window.innerWidth;
    if (want !== slideRotated) {
      slideRotated = want;
      slideshowEl.classList.toggle("rotated", want);
      if (slidesOpen && deck.length) renderSlide();
    }
  }

  function renderSlide() {
    var vis = visibleIndices();
    if (vis.indexOf(cur) === -1) {
      var later = vis.filter(function (i) { return i > cur; });
      cur = later.length ? later[0] : vis[vis.length - 1];
    }
    var s = deck[cur];
    slStage.innerHTML = "";
    var wrap = el("div", "sl-content");
    var main;
    if (s.kind === "title") {
      main = el("div", "sl-title", s.title);
      wrap.appendChild(main);
      if (s.artist) wrap.appendChild(el("div", "sl-artist", s.artist));
    } else {
      if (s.label) wrap.appendChild(el("div", "sl-label", s.label));
      if (slideChords) {
        main = el("div", "sl-chords");
        s.lines.forEach(function (raw) {
          var b = buildLine(raw, s.transpose);
          if (b.hasChords) main.appendChild(el("div", "c", b.chordLine));
          if (b.lyric.trim() !== "") main.appendChild(el("div", null, b.lyric));
        });
      } else {
        var texts = [];
        s.lines.forEach(function (raw) {
          var b = buildLine(raw, 0);
          if (b.lyric.trim() !== "") texts.push(b.lyric.trim());
        });
        main = el("div", "sl-body", texts.join("\n"));
      }
      wrap.appendChild(main);
    }
    slStage.appendChild(wrap);

    var pos = vis.indexOf(cur);
    var multi = deckSongOrder.length > 1;
    var hymnNo = deckSongOrder.indexOf(s.songId) + 1;
    var inHymn = vis.filter(function (i) { return deck[i].songId === s.songId; });
    document.getElementById("slSong").textContent = s.title + (multi ? "  (" + hymnNo + " of " + deckSongOrder.length + ")" : "");
    document.getElementById("slCount").textContent = (inHymn.indexOf(cur) + 1) + " / " + inHymn.length;
    var prevHymn = document.getElementById("slPrevHymn"), nextHymn = document.getElementById("slNextHymn");
    prevHymn.style.display = nextHymn.style.display = multi ? "" : "none";
    prevHymn.disabled = hymnNo <= 1 && inHymn.indexOf(cur) === 0;
    nextHymn.disabled = hymnNo >= deckSongOrder.length;
    document.getElementById("slBar").style.width = (vis.length ? ((pos + 1) / vis.length) * 100 : 0) + "%";
    document.getElementById("slPrev").disabled = pos <= 0;
    document.getElementById("slNext").disabled = pos >= vis.length - 1;
    var cb = document.getElementById("slChords");
    cb.className = "sl-btn" + (slideChords ? " active" : "");
    cb.setAttribute("aria-pressed", slideChords ? "true" : "false");
    fitSlide(wrap, main, s);
  }

  // Shrink the text until the whole slide fits the screen.
  function fitSlide(wrap, main, s) {
    var isChords = main.classList.contains("sl-chords");
    var viewH = slideshowEl.clientHeight || window.innerHeight;
    var size;
    if (s.kind === "title") size = Math.min(120, Math.floor(viewH * 0.14));
    else if (isChords) size = Math.min(54, Math.floor(viewH * 0.06));
    else size = Math.min(104, Math.floor(viewH * 0.11));
    main.style.fontSize = size + "px";
    var cs = window.getComputedStyle(slStage);
    var availH = slStage.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    var availW = slStage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    if (!(availH > 0) || !(availW > 0)) return;
    var guard = 0;
    while (guard++ < 90 && size > 12 && (wrap.offsetHeight > availH || main.scrollWidth > availW + 1)) {
      size -= 2;
      main.style.fontSize = size + "px";
    }
  }

  function goSlide(delta) {
    var vis = visibleIndices();
    var target = vis[vis.indexOf(cur) + delta];
    if (target === undefined) { wakeControls(); return; }
    cur = target;
    renderSlide();
  }

  // Jump to the next hymn, or back to the start of the current one.
  function goHymn(delta) {
    var s = deck[cur];
    if (!s) return;
    var vis = visibleIndices();
    var firstOf = function (id) {
      return vis.filter(function (i) { return deck[i].songId === id; })[0];
    };
    var target;
    if (delta < 0 && cur !== firstOf(s.songId)) {
      target = firstOf(s.songId);
    } else {
      var nextId = deckSongOrder[deckSongOrder.indexOf(s.songId) + delta];
      if (nextId === undefined) { wakeControls(); return; }
      target = firstOf(nextId);
    }
    if (target !== undefined) { cur = target; renderSlide(); }
  }

  function goEdge(last) {
    var vis = visibleIndices();
    cur = last ? vis[vis.length - 1] : vis[0];
    renderSlide();
  }

  function wakeControls() {
    slideshowEl.classList.remove("idle");
    clearTimeout(idleTimer);
    idleTimer = setTimeout(function () { slideshowEl.classList.add("idle"); }, 2800);
  }

  function toggleSlideChords() {
    slideChords = !slideChords;
    renderSlide();
  }

  function toggleFullscreen() {
    try {
      if (document.fullscreenElement) document.exitFullscreen();
      else if (slideshowEl.requestFullscreen) slideshowEl.requestFullscreen();
    } catch (e) {}
  }

  function requestWake() {
    try {
      if (navigator.wakeLock && navigator.wakeLock.request) {
        navigator.wakeLock.request("screen").then(function (l) { wakeLock = l; }).catch(function () {});
      }
    } catch (e) {}
  }

  function releaseWake() {
    try { if (wakeLock) { wakeLock.release(); wakeLock = null; } } catch (e) {}
  }

  function finishSlideshow() {
    if (!slidesOpen) return;
    slidesOpen = false;
    var last = deck[cur];
    var endSongId = last ? last.songId : null;
    slideshowEl.classList.remove("open", "blank", "idle");
    slStage.innerHTML = "";
    clearTimeout(idleTimer);
    releaseWake();
    try { if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen(); } catch (e) {}
    leaveLandscape();
    deck = [];
    deckSongOrder = [];
    if (endSongId && endSongId !== state.activeId && songExists(endSongId)) selectSong(endSongId);
  }

  function closeSlideshow() {
    if (!slidesOpen) return;
    var usedHistory = false;
    try {
      if (history.state && history.state.songbookSlides) { usedHistory = true; history.back(); }
    } catch (e) {}
    if (!usedHistory) finishSlideshow();
  }

  window.addEventListener("popstate", function () { if (slidesOpen) finishSlideshow(); });

  function bindSlideButton(id, fn) {
    document.getElementById(id).addEventListener("click", function (e) {
      e.stopPropagation();
      fn();
      e.currentTarget.blur();
      wakeControls();
    });
  }
  bindSlideButton("slChords", toggleSlideChords);
  bindSlideButton("slFull", toggleFullscreen);
  bindSlideButton("slClose", closeSlideshow);
  bindSlideButton("slPrev", function () { goSlide(-1); });
  bindSlideButton("slPrevHymn", function () { goHymn(-1); });
  bindSlideButton("slNextHymn", function () { goHymn(1); });
  bindSlideButton("slNext", function () { goSlide(1); });

  slideshowEl.addEventListener("click", function (e) {
    if (e.target.closest && e.target.closest(".sl-top, .sl-bottom")) return;
    if (Date.now() - lastSwipe < 400) return;
    if (slideshowEl.classList.contains("blank")) { slideshowEl.classList.remove("blank"); return; }
    var w = slideRotated ? window.innerHeight : (slideshowEl.clientWidth || window.innerWidth);
    var x = slideRotated ? e.clientY : e.clientX;
    if (x < w * 0.33) goSlide(-1); else goSlide(1);
    wakeControls();
  });
  slideshowEl.addEventListener("mousemove", wakeControls);
  slideshowEl.addEventListener("touchstart", function (e) {
    var t = e.touches && e.touches[0];
    if (t) { touchX = t.clientX; touchY = t.clientY; }
    wakeControls();
  }, { passive: true });
  slideshowEl.addEventListener("touchend", function (e) {
    var t = e.changedTouches && e.changedTouches[0];
    if (!t || touchX === null) return;
    var dx = t.clientX - touchX, dy = t.clientY - touchY;
    touchX = null;
    if (slideRotated) { var ldx = dy, ldy = -dx; dx = ldx; dy = ldy; }
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      lastSwipe = Date.now();
      goSlide(dx < 0 ? 1 : -1);
    }
  }, { passive: true });

  document.addEventListener("keydown", function (e) {
    if (!slidesOpen) return;
    var k = e.key;
    var onButton = e.target && e.target.tagName === "BUTTON";
    if (k === "ArrowRight" || k === "PageDown" || k === "ArrowDown" || ((k === " " || k === "Enter") && !onButton)) { e.preventDefault(); goSlide(1); }
    else if (k === "ArrowLeft" || k === "PageUp" || k === "ArrowUp" || k === "Backspace") { e.preventDefault(); goSlide(-1); }
    else if (k === "Home") { e.preventDefault(); goEdge(false); }
    else if (k === "End") { e.preventDefault(); goEdge(true); }
    else if (k === "Escape") { closeSlideshow(); }
    else if (k === "f" || k === "F") { toggleFullscreen(); }
    else if (k === "n" || k === "N") { goHymn(1); }
    else if (k === "p" || k === "P") { goHymn(-1); }
    else if (k === "c" || k === "C") { toggleSlideChords(); }
    else if (k === "b" || k === "B" || k === ".") { slideshowEl.classList.toggle("blank"); }
    else return;
    wakeControls();
  });

  window.addEventListener("resize", function () {
    if (!slidesOpen) return;
    updateRotation();
    if (deck.length) renderSlide();
  });
  window.addEventListener("orientationchange", function () { if (slidesOpen) updateRotation(); });
  document.addEventListener("fullscreenchange", function () {
    document.getElementById("slFull").textContent = document.fullscreenElement ? "Exit fullscreen" : "Fullscreen";
    if (slidesOpen && deck.length) renderSlide();
  });
  document.addEventListener("visibilitychange", function () {
    if (slidesOpen && document.visibilityState === "visible") requestWake();
  });

  // 12. DESKTOP SIDEBAR CONTROLS

  function applySidebar() {
    var app = document.getElementById("app");
    var page = app.getAttribute("data-current-page") || "home";
    app.classList.toggle("side-hidden", state.sideHidden);
    var h = document.getElementById("sideHandle");
    var hidden = state.sideHidden;
    h.setAttribute("aria-controls", "sidebar");
    h.setAttribute("aria-expanded", hidden ? "false" : "true");
    var sectionLabel = page === "lessons" ? "lesson titles"
      : page === "soul-winning" ? "Soul Winning sections"
        : page === "home" ? "Home links" : "hymn list";
    var label = (hidden ? "Show the " : "Hide the ") + sectionLabel;
    h.setAttribute("aria-label", label);
    h.title = label + " (press [ )";
    document.getElementById("sideHandleIcon").innerHTML = hidden ? "&#8250;" : "&#8249;";
  }

  function toggleSidebar() {
    state.sideHidden = !state.sideHidden;
    savePrefs();
    applySidebar();
  }

  document.getElementById("sideHandle").addEventListener("click", function (e) {
    toggleSidebar();
    e.currentTarget.blur();
  });
  document.addEventListener("keydown", function (e) {
    if (e.key !== "[" || e.ctrlKey || e.metaKey || e.altKey) return;
    var t = e.target, tag = t && t.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (t && t.isContentEditable)) return;
    if (slidesOpen) return;
    toggleSidebar();
  });

  // 13. MOBILE NAVIGATION DRAWER

  var appEl = document.getElementById("app");
  function syncSectionNavAria() {
    var open = appEl.classList.contains("drawer-open");
    document.querySelectorAll(".section-nav-btn").forEach(function (button) {
      var expanded = open && button.getAttribute("data-page") === appEl.getAttribute("data-current-page");
      button.setAttribute("aria-expanded", expanded ? "true" : "false");
    });
  }
  function closeDrawer() {
    appEl.classList.remove("drawer-open");
    syncSectionNavAria();
  }
  document.getElementById("closeDrawer").addEventListener("click", closeDrawer);
  document.getElementById("scrim").addEventListener("click", closeDrawer);

  // Main section navigation (the existing Hymns interface remains intact).
  var sectionPages = {
    home: document.getElementById("homePage"),
    hymns: document.getElementById("stage"),
    lessons: document.getElementById("lessonsPage"),
    "soul-winning": document.getElementById("soulWinningPage")
  };
  var sectionNavButtons = document.querySelectorAll(".section-nav-btn");
  var homePageLinks = document.querySelectorAll(".home-card[data-page]");
  var soulVerseScrim = document.getElementById("soulVerseModalScrim");
  var soulVerseTitle = document.getElementById("soulVerseModalTitle");
  var soulVerseBody = document.getElementById("soulVerseModalBody");
  var soulVerseSave = document.getElementById("soulVerseSave");
  var soulVerseSaveStatus = document.getElementById("soulVerseSaveStatus");
  var lastSoulVerseTrigger = null;
  var SOUL_VERSE_EDITS_KEY = "songbook:soul-verse-edits";
  var SOUL_VERSES = {
    "rom-3": [
      { reference: "Roma 3:10", text: "Walay tawo nga hingpit nga matarong sa atubangan sa Dios." },
      { reference: "Roma 3:23", text: "Ang tanan nakasala ug napakyas sa pagkab-ot sa himaya sa Dios." }
    ],
    "rom-6": [{ reference: "Roma 6:23", text: "Ang sangpotanan sa sala mao ang kamatayon, apan ang gasa sa Dios mao ang kinabuhing walay kataposan pinaagi kang Cristo Jesus." }],
    "rom-5": [{ reference: "Roma 5:8", text: "Gipakita sa Dios ang iyang gugma kanato: bisan mga makasasala pa kita, namatay si Cristo alang kanato." }],
    "rom-4": [{ reference: "Roma 4:25", text: "Gitugyan si Jesus aron mag-antos tungod sa atong mga sala, ug gibanhaw aron kita isipon nga matarong sa Dios." }],
    "rom-10-9": [
      { reference: "Roma 10:9", text: "Maluwas ka kon ipahayag nimo nga si Jesus mao ang Ginoo ug motuo ka nga gibanhaw siya sa Dios." },
      { reference: "Roma 10:10", text: "Pinaagi sa pagtuo sa kasingkasing, isipon kita sa Dios nga matarong; pinaagi sa pagsugid, ipahayag nato ang atong pagtuo." }
    ],
    "rom-10-13": [{ reference: "Roma 10:13", text: "Ang matag usa nga motawag sa ngalan sa Ginoo maluwas." }],
    "eph-2": [
      { reference: "Efeso 2:8", text: "Naluwas kamo pinaagi sa grasya sa Dios ug sa inyong pagtuo; ang kaluwasan gasa sa Dios, dili gikan sa inyong kaugalingon." },
      { reference: "Efeso 2:9", text: "Dili kini resulta sa inyong mga buhat, busa walay angay manghambog." }
    ],
    "john-5": [{ reference: "Juan 5:24", text: "Ang maminaw sa pulong ni Jesus ug motuo sa Amahan nga nagpadala kaniya adunay kinabuhing dayon; nakalabang na siya gikan sa kamatayon ngadto sa kinabuhi." }],
    "1john-5": [
      { reference: "1 Juan 5:11", text: "Mao kini ang pamatuod: gihatagan kita sa Dios ug kinabuhing dayon, ug anaa kini sa iyang Anak." },
      { reference: "1 Juan 5:12", text: "Ang nakig-uban sa Anak adunay kinabuhi; ang wala makig-uban sa Anak sa Dios walay maong kinabuhi." },
      { reference: "1 Juan 5:13", text: "Kini gisulat ngadto kaninyo nga motuo sa Anak sa Dios aron masayran ninyo nga anaa kaninyo ang kinabuhing dayon." }
    ]
  };

  function getSoulVerseEdits() {
    try { return JSON.parse(localStorage.getItem(SOUL_VERSE_EDITS_KEY) || "{}"); }
    catch (err) { return {}; }
  }

  function loadSoulVerseEdits() {
    var localEdits = getSoulVerseEdits();
    if (!db) return Promise.reject(new Error("Shared scripture storage is unavailable."));
    return db.from("soul_verse_edits").select("verse_reference, text").then(function (res) {
      if (res && res.error) throw res.error;
      var edits = {};
      (res.data || []).forEach(function (row) { edits[row.verse_reference] = row.text; });

      // Bring any older browser-only editor changes into shared storage once.
      var legacyRows = [];
      if (canEdit()) Object.keys(localEdits).forEach(function (reference) {
        if (!Object.prototype.hasOwnProperty.call(edits, reference)) {
          legacyRows.push({ verse_reference: reference, text: localEdits[reference] });
        }
      });
      if (!legacyRows.length) return edits;
      return db.from("soul_verse_edits").upsert(legacyRows, { onConflict: "verse_reference" }).then(function (saveRes) {
        if (saveRes && saveRes.error) throw saveRes.error;
        legacyRows.forEach(function (row) { edits[row.verse_reference] = row.text; });
        return edits;
      });
    });
  }

  function renderSoulVerseEntries(verses, savedVerseEdits, editable) {
    soulVerseBody.innerHTML = "";
    verses.forEach(function (verse) {
      var block = el("div", "soul-verse-entry");
      block.appendChild(el("strong", null, verse.reference));
      var wording = Object.prototype.hasOwnProperty.call(savedVerseEdits, verse.reference)
        ? savedVerseEdits[verse.reference] : verse.text;
      if (editable) {
        var editor = el("textarea", "soul-verse-editor");
        editor.setAttribute("aria-label", "Temporary Cebuano wording for " + verse.reference);
        editor.setAttribute("data-verse-reference", verse.reference);
        editor.rows = 3;
        editor.value = wording;
        block.appendChild(editor);
      } else {
        block.appendChild(el("p", "soul-verse-text", wording));
      }
      soulVerseBody.appendChild(block);
    });
  }

  function updateSoulVerseEditorAccess(editable) {
    soulVerseSave.hidden = !editable;
    document.getElementById("soulVerseModalActions").hidden = !editable;
  }

  function refreshSoulVerseEditorAccess() {
    if (!soulVerseScrim.classList.contains("open") || !lastSoulVerseTrigger) return;
    var verses = SOUL_VERSES[lastSoulVerseTrigger.getAttribute("data-scripture")];
    if (!verses) return;
    var editable = canEdit();
    updateSoulVerseEditorAccess(editable);
    renderSoulVerseEntries(verses, getSoulVerseEdits(), editable);
  }

  function closeSoulVerseModal() {
    soulVerseScrim.classList.remove("open");
    if (lastSoulVerseTrigger) lastSoulVerseTrigger.focus();
  }

  document.getElementById("soulWinningPage").addEventListener("click", function (event) {
    var reference = event.target.closest("[data-scripture]");
    if (!reference) return;
    var verses = SOUL_VERSES[reference.getAttribute("data-scripture")];
    if (!verses) return;
    lastSoulVerseTrigger = reference;
    soulVerseTitle.textContent = reference.textContent.trim();
    updateSoulVerseEditorAccess(canEdit());
    soulVerseBody.textContent = "Nag-load sa mga bersikulo…";
    soulVerseSaveStatus.textContent = "";
    soulVerseScrim.classList.add("open");
    document.getElementById("soulVerseModalClose").focus();
    loadSoulVerseEdits().then(function (savedVerseEdits) {
      if (soulVerseTitle.textContent !== reference.textContent.trim()) return;
      try { localStorage.setItem(SOUL_VERSE_EDITS_KEY, JSON.stringify(savedVerseEdits)); } catch (e) {}
      renderSoulVerseEntries(verses, savedVerseEdits, canEdit());
    }).catch(function () {
      if (soulVerseTitle.textContent !== reference.textContent.trim()) return;
      var editable = canEdit();
      renderSoulVerseEntries(verses, editable ? getSoulVerseEdits() : {}, editable);
      if (editable) soulVerseSaveStatus.textContent = "Dili ma-load ang shared verses. Susiha ang Supabase setup ug koneksyon.";
    });
  });

  soulVerseSave.addEventListener("click", function () {
    if (!canEdit()) return;
    if (!db) {
      soulVerseSaveStatus.textContent = "Walay koneksyon sa shared storage. Dili na-save ang kausaban.";
      return;
    }
    var edits = getSoulVerseEdits();
    var rows = [];
    soulVerseBody.querySelectorAll("[data-verse-reference]").forEach(function (editor) {
      var reference = editor.getAttribute("data-verse-reference");
      edits[reference] = editor.value.trim();
      rows.push({ verse_reference: reference, text: edits[reference] });
    });
    if (!rows.length) {
      soulVerseSaveStatus.textContent = "Ayaw una i-save: wala pa na-load ang mga bersikulo. Hulat gamay ug sulayi usab.";
      return;
    }
    soulVerseSave.disabled = true;
    soulVerseSaveStatus.textContent = "Gina-save ang mga kausaban…";
    db.from("soul_verse_edits").upsert(rows, { onConflict: "verse_reference" }).then(function (res) {
      if (res && res.error) throw res.error;
      try { localStorage.setItem(SOUL_VERSE_EDITS_KEY, JSON.stringify(edits)); } catch (e) {}
      soulVerseSaveStatus.textContent = "Na-save ug gipaambit sa tanang mobisita.";
    }).catch(function (err) {
      if (window.console && console.error) console.error("Saving verses failed:", err);
      var code = err && err.code ? String(err.code) : "";
      var reason = !navigator.onLine ? "Offline ka karon."
        : code === "42P01" || code === "PGRST205" ? "Wala pa'y 'soul_verse_edits' table sa Supabase."
        : code === "42501" ? "Wala'y permiso ang account (Supabase policy)."
        : code === "42P10" || code === "23505" ? "Kulang ang unique key sa 'verse_reference' column."
        : (err && err.message) ? err.message : "";
      soulVerseSaveStatus.textContent = "Wala ma-save." + (reason ? " " + reason : "") + (code ? " [" + code + "]" : "");
    }).then(function () { soulVerseSave.disabled = false; });
  });

  document.getElementById("soulVerseModalClose").addEventListener("click", closeSoulVerseModal);
  soulVerseScrim.addEventListener("click", function (event) {
    if (event.target === soulVerseScrim) closeSoulVerseModal();
  });
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && soulVerseScrim.classList.contains("open")) closeSoulVerseModal();
  });

  function showSection(page) {
    if (!sectionPages[page]) return;
    var app = document.getElementById("app");
    app.setAttribute("data-current-page", page);
    app.classList.remove("section-home", "section-lessons", "section-soul-winning");
    if (page !== "hymns") app.classList.add("section-" + page);
    applySidebar();

    Object.keys(sectionPages).forEach(function (key) {
      var view = sectionPages[key];
      if (key === "hymns") {
        view.style.display = page === "hymns" ? "" : "none";
      } else {
        view.hidden = key !== page;
      }
    });

    sectionNavButtons.forEach(function (button) {
      var active = button.getAttribute("data-page") === page;
      button.classList.toggle("active", active);
      if (active) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    });
    closeDrawer();
    syncSectionNavAria();
    if (page === "hymns") renderAll();
    if (page === "lessons") renderBiblicalLessons();
    if (page === "home" || page === "soul-winning") renderSongList();
  }

  sectionNavButtons.forEach(function (button) {
    button.addEventListener("click", function () {
      var page = button.getAttribute("data-page");
      var currentPage = appEl.getAttribute("data-current-page");
      var isMobile = window.matchMedia("(max-width: 760px)").matches;
      if (isMobile && page === currentPage) {
        appEl.classList.toggle("drawer-open");
        syncSectionNavAria();
        return;
      }
      showSection(page);
      if (isMobile) {
        appEl.classList.add("drawer-open");
        syncSectionNavAria();
      }
    });
  });
  homePageLinks.forEach(function (button) {
    button.addEventListener("click", function () { showSection(button.getAttribute("data-page")); });
  });

  // 14. PAGE EVENT WIRING AND THEME CONTROLS

  document.getElementById("searchInput").addEventListener("input", renderSongList);
  document.getElementById("newSongBtn").addEventListener("click", function () {
    if (document.getElementById("app").getAttribute("data-current-page") === "lessons") {
      lessonPageState.editId = "";
      lessonPageState.view = "form";
      renderBiblicalLessons();
    } else startNewSong();
    closeDrawer();
  });

  var themeToggle = document.getElementById("themeToggle");
  var themeLabel = document.getElementById("themeLabel");
  function currentIsDark() {
    var attr = document.documentElement.getAttribute("data-theme");
    if (attr === "dark") return true;
    if (attr === "light") return false;
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  }
  function updateThemeLabel() {
    themeLabel.textContent = currentIsDark() ? "Stage lights on" : "Stage lights off";
  }
  themeToggle.addEventListener("click", function () {
    var next = currentIsDark() ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    savePrefs();
    updateThemeLabel();
  });

  // 15. APP INSTALLATION PROMPT

  var installRow = document.getElementById("installRow");
  var installBtn = document.getElementById("installBtn");
  var deferredInstallEvent = null;

  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    deferredInstallEvent = e;
    installRow.classList.add("visible");
  });

  installBtn.addEventListener("click", function () {
    if (!deferredInstallEvent) return;
    deferredInstallEvent.prompt();
    deferredInstallEvent.userChoice.finally(function () {
      deferredInstallEvent = null;
      installRow.classList.remove("visible");
    });
  });

  window.addEventListener("appinstalled", function () {
    installRow.classList.remove("visible");
    deferredInstallEvent = null;
  });

  // 16. APPLICATION STARTUP AND SERVICE-WORKER REGISTRATION

  loadPrefs();
  applySidebar();
  showSection("home");
  state.lists = loadLists();
  loadCachedLessons();
  cacheLessons();
  // Paint the last synced copy immediately. The remote request below can
  // refresh it when available, but must never be required to open the book.
  var startupCache = loadCachedSongs();
  if (startupCache) {
    state.songs = mergeWithPending(startupCache);
    state.loading = false;
    state.offline = !navigator.onLine;
  }
  updateThemeLabel();
  renderAll();
  fetchAndSetSongs();
  loadBiblicalLessons();
  subscribeRealtime();
  initAuth();

  // Register the offline worker and check for newer versions whenever
  // the app opens, returns to the foreground, or reconnects.
  try {
    if ("serviceWorker" in navigator) {
      var updateNotice = document.getElementById("appUpdateNotice");
      var applyUpdate = document.getElementById("appUpdateApply");
      var dismissUpdate = document.getElementById("appUpdateLater");

      function showUpdateWhenReady(worker) {
        if (!worker) return;
        worker.addEventListener("statechange", function () {
          if (worker.state === "installed" && navigator.serviceWorker.controller && updateNotice) {
            updateNotice.hidden = false;
          }
        });
      }

      navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(function (registration) {
        if (registration.waiting && navigator.serviceWorker.controller && updateNotice) updateNotice.hidden = false;
        if (registration.installing) showUpdateWhenReady(registration.installing);
        registration.addEventListener("updatefound", function () {
          showUpdateWhenReady(registration.installing);
        });

        function checkForAppUpdate() {
          if (navigator.onLine) registration.update().catch(function () {});
        }
        checkForAppUpdate();
        window.addEventListener("online", checkForAppUpdate);
        document.addEventListener("visibilitychange", function () {
          if (document.visibilityState === "visible") checkForAppUpdate();
        });
      }).catch(function () {});

      if (applyUpdate) applyUpdate.addEventListener("click", function () { window.location.reload(); });
      if (dismissUpdate) dismissUpdate.addEventListener("click", function () { updateNotice.hidden = true; });
    }
  } catch (e) {}

})();
