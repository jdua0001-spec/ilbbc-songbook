ILBBC HYMNS & DISCIPLESHIP LESSONS APP

FILES
- index.html: Main app. Keeps the existing hymn/songbook features and Supabase authentication.
- sw.js: Offline service worker. Cache version was updated so browsers fetch the new app shell.
- learning_resources_setup.sql: Creates the shared Biblical Lessons table, editor-only write policies, and seeds the built-in Cebuano lessons.

WHAT CHANGED
- Header: “Imelda Labason Bible Baptist Church | Hymns & Discipleship Lessons”.
- Removed the extra book graphic and church-name label above the hymn list.
- Added sidebar navigation for Hymns, Discipleship Lessons, and Guide to Soul Winning.
- Hamburger button controls the sidebar on desktop and the slide-out drawer on mobile.
- Desktop side-handle toggle remains available; mobile drawer closes when a section is selected, the scrim is tapped, or Escape is pressed.
- Every section uses the same collapsible sidebar. Home shows quick links, Hymns and Discipleship Lessons show their libraries, and Soul Winning Guide lists its four section links.
- Discipleship Lessons reuses the Hymns sidebar, search, editor sign-in, and collapse toggle. Editors can add, edit, and delete searchable Cebuano lessons; lesson changes are shared through Supabase.
- Guide to Soul Winning presents an original Cebuano four-part approach using the Romans Road: start a respectful conversation, explain the Gospel, invite a voluntary response, and follow up. Clicking a scripture reference opens an editable temporary Cebuano paraphrase. Edits are saved in the current browser using local storage, so they can be replaced with the church's chosen Bible wording.
- Existing hymn search, lyrics/chords, transpose, editor sign-in, song lists, and offline song cache are retained.
- The app shell checks for fresh HTML, CSS, and JavaScript when online, falls back to cached files offline, and prompts when a service-worker update is ready.

SUPABASE SETUP REQUIRED FOR SHARED LESSON EDITING
1. Back up your current Supabase project before applying schema changes.
2. Open Supabase Dashboard -> SQL Editor.
3. Run learning_resources_setup.sql from the songbook folder. This creates or updates the category constraint, seeds the lessons, and enables row-level security. Re-run it after deploying the added discipleship category.
4. The SQL expects the existing public.is_editor() function used by the hymn editor to be present and to return true for approved editors.
5. Test while signed out: lessons should be readable, but add/edit/delete controls should not appear.
6. Sign in with an approved editor account and test adding, editing, and deleting a lesson.

The lesson editor is intentionally protected by the existing editor sign-in and Supabase row-level security. Do not expose the Supabase service-role key in this app. The existing publishable/anon key remains in the client as before.

DEPLOYMENT
Upload the complete songbook folder, including index.html, css/style.css, js/app.js, sw.js, and learning_resources_setup.sql, to your hosting/deployment workflow. Run the SQL migration in Supabase separately. Use HTTPS for service-worker/PWA functionality. After deployment, refresh the app; the service-worker cache version has been bumped to force the new shell to load.

VALIDATION
The inline JavaScript was checked with Node.js syntax validation and the HTML was checked for duplicate IDs. This is a source-level validation; still test the deployed app in current desktop and mobile browsers and verify Supabase policies against your actual editor configuration.
