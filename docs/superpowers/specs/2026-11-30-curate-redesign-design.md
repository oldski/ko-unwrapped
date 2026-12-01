# Curate page redesign: search, shape and a transition-first set view

Date: 2026-11-30
Status: awaiting Kris's approval
Mockups: `.superpowers/brainstorm/56913-1796048837/content/curate-layout.html` and `set-view.html` (layout sketches, not final polish)

## Intent

`/curate` builds a set from seed tracks and pushes it to Spotify as a playlist.
Kris then turns on Spotify's mix feature so the songs blend into each other.
The page exists to produce **the best possible transitions**. Later, Kris wants
to take these playlists into DJ software to learn how tracklists are built.

Today the page is clunky on desktop and mobile:

- Search only covers the library, and misses tracks that are there (typing
  an artist and a title together returns nothing).
- Shape (length, popularity, genres) hides in a tab and gets forgotten.
- On a phone, search sits below the set and seeds, so picks happen off screen.
- The set is a row of energy bars. There is no readable tracklist, transitions
  can only be inspected one at a time, and reordering does not work on touch.

## Goals

1. One search box that finds tracks in the library and on Spotify.
2. Search that matches multi-word queries and can be narrowed by vibe.
3. Shape as its own always-visible component next to the Build button.
4. A full-screen track picker on mobile that keeps the picks in view.
5. A set view where every transition is visible and a rough one can be fixed.
6. Everything usable by touch, including reordering.
7. Seeds, set and shape survive a page reload.

## Non-goals (this project)

- Raising tempo and key coverage. This is the agreed follow-up project and the
  biggest lever on real transition quality. Many transitions will read
  "can't be judged" until it lands.
- Keeping chosen tracks and regenerating the rest.
- DJ software export.
- Editing the playlist description in the push dialog.
- Adding a searched track straight into the set (search feeds seeds only).
- Forcing seeds into the generated set. The director may still omit them.
- Genre chips in the vibe filter, chunked playlist push, and the other items
  already filed as curation follow-ups.

## Anti-goals

- A picker that hides what has been picked.
- A transition signal carried by colour alone. Every line says what it is.
- Horizontal page scroll at 360px wide.
- A new visual identity. The page keeps the app's tokens and type.

## Constraints

- Next 16, React 19, Tailwind 4, no new dependencies expected.
- Use the existing tokens in `app/globals.css` (`--surface-*`, `--ink-*`,
  `--line`), Clash Display for display type (`font-display`, `font-figure`),
  JetBrains Mono for everything else, and `SectionRule` for section headings.
- All `/api/curation` routes require the owner session (`getSession()`), 401
  otherwise.
- The set builder only accepts seeds that exist in the `tracks` table.
- Dev timings are far worse than production. Judge speed with
  `next build && next start`. Log in locally at `127.0.0.1:3000`.

## Approaches

**Reaching beyond the library**

1. One box, two result groups, "In your library" then "On Spotify". **Picked by Kris.**
2. A Library / Spotify switch. Simpler, but one more control and the user has
   to guess where a track lives.
3. Spotify only when the library has no match. Quiet, but blocks reaching
   outside for an artist already partly in the library.

**Typo tolerance** (Claude's call)

1. Fuzzy matching in Postgres with `pg_trgm`. Needs an extension and a migration.
2. Lean on Spotify's own search, and fold any Spotify result that is already
   in the library up into the library group. **Picked.** No migration, and a
   misspelt query still surfaces library tracks.

**The set view**

1. A tracklist where the line between two rows is the transition, with the
   energy bars reduced to a strip. **Picked by Kris from the mockup.**
2. Keep the bars as the main view and add a list beneath. Rejected: the bars
   are unreadable on a phone and do not show transitions.

**Mobile picker**: full-screen dialog with picks pinned at the bottom. **Decided by Kris.**

## Design

### 1. Search

**Library search** (`GET /api/curation/tracks`)

- Split `q` on whitespace. Every word must match the track name or one of the
  track's artist names, case-insensitive. "radiohead creep" matches.
- `q` and `tags` can be sent together and both apply.
- New `ids` parameter returns the tracks with those ids. Seeding from a
  session uses it, replacing the current "From session" placeholder rows.
- Every row also returns `bpm`, `camelotKey` and up to three `tags`.
- Still ordered by plays, limit 30.

**Spotify search** (new `GET /api/curation/spotify-search?q=`)

- Uses the existing client-credentials token in
  `lib/curation/agent/spotifySearch.ts`, extended to return up to 10 tracks.
- Results whose Spotify id is already in `tracks` come back as library rows.
  The client merges them into the library group without duplicates. The rest
  come back as Spotify rows.

**Importing a Spotify track** (new `POST /api/curation/tracks/import`)

- Body: `{ spotifyTrackId }`. Called when a Spotify row is added, not on search.
- Inserts the track and its artists the way `resolveTracks.ts` does today, and
  returns a library row. If the track already exists, returns that row.
- Before responding, the route also runs vibe tagging (`tagTrackIds`), artist
  genre enrichment (`enrichArtistGenres`, which picks up any artist not yet
  fetched) and a tempo/key lookup (`lookupMix`). Without tags and genres an
  imported seed gives the candidate scorer almost nothing to match on, so the
  set would be picked on popularity alone. Each step is best-effort: a
  failure in one does not fail the import. (Claude's call.)
- The request therefore takes a few seconds. The client adds the seed to the
  tray straight away, marked "Analysing", and the Build button is disabled
  and reads "Analysing 1 new track…" until every import has returned.
- Imported tracks have zero plays, like discovered tracks today.

**Client behaviour**

- Library results debounce at 250ms as now. Spotify results start at two
  characters, debounce at 350ms and load independently, so library rows never
  wait on Spotify.
- If Spotify fails, the group shows "Spotify search didn't respond. Library
  results are unaffected." and nothing else changes.
- With a vibe filter on, the Spotify group is replaced by one line: "Vibe
  filters only cover your library."
- No library matches: "Nothing in your library matches." The Spotify group
  still shows.

### 2. The track picker

One `TrackPicker` component, used two ways.

- **At `lg` and up:** inline in the right column, as in the mockup.
- **Below `lg`:** opened by an "Add tracks" button as a full-screen dialog.
  Focus is trapped, the search box takes focus, page scroll is locked, and ✕,
  Done or Escape closes it. A bar pinned to the bottom shows a thumbnail for
  each pick (tap one to remove it), "3 picked", and Done.

Inside the picker:

- Search box, full width, with a clear button.
- Under it, the active vibe chips (each removable) and "+ Vibe", which opens
  the tag list with counts. Several vibes narrow together, as they do now.
- **Empty search box:** three browse views, Most played, Recent and Sessions.
  Typing replaces them with results. Clearing returns to the last view. The
  Vibes tab goes away.
- **Rows:** art, title, artist. Library rows add play count, tempo and key
  where known. Each row ends in an add button at least 40px square that is
  always visible. It shows a spinner while a Spotify track imports, then a
  tick. Tapping the tick removes the seed. A failed import restores the plus
  and shows "Couldn't add that track. Try again." under the row.
- Sessions keep their card layout and "Use as seeds" action.

### 3. Shape

- `ShapeSummary`: one line, always visible beside the Build controls, with a
  "Change" action. Wording:
  - length: "45 to 60 min"
  - popularity: "any popularity" at 0 to 100, otherwise "popularity 20 to 80"
  - genres: "all genres", "only downtempo, dub", "no trip hop", or both joined
- `ShapeEditor`: opens in place on desktop and as a bottom sheet below `lg`.
  Four number fields with visible labels for both ends of each range, and two
  genre fields where Enter or a comma turns text into a removable chip.
- Changes apply as they are made. The close button reads "Done". (The mockup
  says "Save shape". Claude's call to match the picker's "Done".)
- A minimum above its maximum is corrected on blur.

### 4. Page layout

- **Desktop:** two columns as now. Left: the set, then seeds, the shape line,
  the Familiar / Balanced / Adventurous choice and the Build button. Right:
  the picker.
- **Mobile, before a set exists:** seeds, "Add tracks", shape, the three-way
  choice, then the empty set. The Build button sits in a bar pinned to the
  bottom of the screen.
- **Mobile, once a set exists:** the set moves to the top, with seeds, "Add
  tracks", shape and the three-way choice below it. The pinned bar stays.
- The Build button reads "Build the set", then "Rebuild the set" once a set
  exists.
- Rebuilding replaces the whole set. If the set has been changed by hand
  since it was built (a move, swap, fix or removal), Rebuild asks first:
  "Rebuild replaces this set, including your changes." with "Rebuild" and
  "Keep this set". An untouched set rebuilds without asking. Same on desktop.
- A "Start over" action in the header clears seeds, set and shape after one
  confirmation.

### 5. The set view

**Header**

- Total length and track count, as now.
- A verdict line counting transitions by rating, leaving out zeros:
  "6 clean, 1 lift, 1 clash, 1 can't be judged".
- "Smooth the order" and "Push to Spotify".

**Energy strip**

- The current bars at about 44px tall, with no art inside them. Tapping a bar
  scrolls to and opens that track.

**Tracklist**

- A numbered row per track: art, title, artist, tempo, key. Tags mark "seed"
  (the track is in the current seeds) and "new" (source is discovery).
- Tapping a row opens it in place: the director's note for the track, then
  Move up, Move down, Swap and Remove.
- On desktop a grip also allows drag to reorder. The buttons work everywhere.

**Transitions**

Between each pair of rows sits one line. Its rating comes from a new pure
function, `rateJoin(a, b)`, built on `harmonicCompat`:

| Rating | Key | Tempo change | Colour | Example text |
|---|---|---|---|---|
| clean | same or adjacent | 3% or less | green | "8A to 9A, tempo +1.7%" |
| lift | same number, other letter | over 3% up to 6% | amber | "3B to 3A, a lift in energy" |
| clash | anything else | over 6% | red | "9A to 3B clashes, tempo +9.2%" |
| can't be judged | unknown | unknown | dotted, muted | "No tempo or key for Sunset Lover" |

- The rating is the worse of the key rating and the tempo rating. If only one
  is known, that one decides and the text names only what is known.
- The thresholds are Claude's call, based on the usual pitch range of DJ decks.
- A clash line carries a "Fix" button. Any line with a director's transition
  note can be tapped to read it.

**Fixing a transition**

- "Fix" opens a panel under the line with three choices: replace the incoming
  track (default), replace the outgoing track, or put a track between.
- Candidates are the spare tracks from the last build that are not in the set.
  A new pure function, `suggestFixes`, returns up to five.
- "Better" is judged by rating, not cost. Ratings order clean, lift, can't be
  judged, clash. A candidate's result is the worse of the two transitions it
  would create (into it and out of it). At the ends of the set there is only
  one.
- A candidate counts as a fix only if its result is clean or lift. Trading a
  clash for "can't be judged" is not a fix, so spare tracks with no tempo or
  key never appear. This is deliberate: most discovery tracks have no mix
  data, and ranking by the `smoothTransitions` cost would put them first.
- For "put a track between", the two new transitions are compared, worst of
  the two, against the one being fixed.
- Fixes are ordered by result (clean before lift), then by the
  `smoothTransitions` cost summed over both sides.
- Each shows its tempo and key and the rating going in and coming out.
- If there are no fixes: "No spare track mixes better here. Rebuild the set,
  or change the order."
- Swap on a track row uses the same ranking, replacing the current
  "score 0.83, energy 0.50" list.

**Order and undo**

- A build arrives smoothed, as now. Manual moves stick.
- "Smooth the order" re-runs `smoothTransitions` on the current order. It is
  disabled when the order would not change. The checkbox, `smoothed` and
  `baseOrder` go away.
- After Remove or Smooth the order, a line offers "Undo" until the next
  change to the set. Undoing a removal also lifts that track's ban from
  rebuilds.

**Transition notes**

- Bug today: notes are stored by position, and the set is reordered straight
  after the build, so they attach to the wrong pairs.
- Fix: when a build returns, key each note by the pair of track ids, using
  the director's original order. Show a note only while that exact pair is
  adjacent.

### 6. Remembering state

- Seeds, shape, the three-way choice, the set, spare tracks, banned tracks,
  notes, narrative and title are saved to `localStorage` under one versioned
  key and restored after the page mounts.
- Every read and write is guarded. Unreadable or old-version data is ignored.
- "Start over" clears it.

### 7. Quality floor

- Visible keyboard focus on every control. Dialog and sheet trap and restore focus.
- Touch targets at least 40px.
- Motion only in response to an action (dialog and sheet opening, a row
  opening), and none under `prefers-reduced-motion`.
- Works from 360px to wide desktop.

## Testing

- Unit tests (vitest, alongside the existing `tests/curation`) for the pure
  parts: query word splitting, `rateJoin`, `suggestFixes`, the shape summary
  wording, note keying and the saved-state reader.
- Manual check at 390px and 1280px against a production build: search inside
  and outside the library, import a Spotify track and build with it, reorder
  by buttons on touch, fix a clash, reload mid-session.

## Left to the builder

- Component and file breakdown inside `app/curate/`.
- Whether to extract the shared track-insert code from `resolveTracks.ts`.
- Whether the dialog and sheet adapt `components/Drawer` or are built fresh.
- How desktop drag is implemented.
- Whether the desktop picker column is sticky.
- Build order. Suggested: search endpoints, then picker, shape and layout,
  then the set view.

## Follow-ups this creates or keeps

- Tempo and key coverage (next project).
- Keep-and-regenerate, DJ export, add-to-set from search, seeds always in the set.
