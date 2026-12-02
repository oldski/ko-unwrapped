# Mixing-first sets, a Fix that works, and genres from your picks: design

Date: 2026-12-02. Status: approved by Kris 2026-12-02. Size: a project.

## Intent

The curate page exists to produce a set whose tracks run into each other
well, so Spotify's mix feature can blend it. After the coverage work
(PR #18) the page can finally judge most transitions, and what it shows is
that a built set mostly clashes: Kris built a 17-track set and 14
transitions needed fixing. The Fix action then either offered nothing or
swapped a track out when Kris expected one to be added. Separately, the
genre controls start at "all genres" and Kris cannot tell what to type.

Kris's ruling (2026-12-02): **when mixing and vibe pull against each
other, mixing wins.**

## What was measured (2026-12-02, live library)

Tracks with both tempo and key: about 5,500 of 7,485.

| Question | Result |
|---|---|
| Two random library tracks, rated by `rateJoin` | 95.4% clash, 2.8% lift, 1.8% clean |
| 17 random tracks after `smoothTransitions` | about 12 of 16 transitions clash |
| A clash, 15 spares: does Fix's default option list anything? | 4% of the time (any of the three options: 11%) |
| Can a 17-track chain with no clash be built through 3 fixed picks, from a random pool of N tracks with data? | N=60: 4% of attempts. N=150: 55%. N=300: 94%. N=600: 100% |
| Tracks whose artists have a genre | 5,240 of 7,485 (70%) |
| Distinct genres | 429, about 2 per artist, narrow ("melodic house", "nu disco", "trip hop") |
| Tracks with tempo and key left by "any genre of this track's artists", 12 random tracks | 2, 9, 26, 87, 87, 247, 264, 298, 357, 842, 851, 1,236 |
| Tracks in the database never played (added by discovery or import) | 252, of which 191 have tempo and key |

So the cause is not ordering. A set chosen for vibe from about 60
candidates cannot be ordered into a clean run, and 15 spares cannot repair
it. A pool of a few hundred can.

## How it works today

- `rankCandidates` scores the whole library against the seeds (genre, tag,
  session, time, popularity) and returns a set's worth plus 30 alternates.
- Discovery adds "new to you" tracks. `fillPoolMix` looks up their tempo
  and key.
- `directSet` (an LLM) picks and orders the set from that pool of roughly
  60 to 80. Its prompt prefers compatible neighbours but nothing enforces
  it. It may leave seeds out.
- The page reorders the result with `smoothTransitions` (greedy, opener
  and closer pinned, half the cost is energy distance).
- 15 leftovers come back as `alternates`. `FixPanel` and the row "swap"
  draw only on those. Fix opens on "Replace <incoming track>". `replace`
  has no undo.
- The genre filter (`genreAllow`, `genreDeny`) is an exact match against
  the genres of a track's artists, applied to library candidates only.
  Genres are never sent to the page.

## Goals

- A built set has no clashes when the pool allows it. Target: a typical
  build with no genre limits has at most 1 clash, measured on real builds.
- Kris's picks are always in the set.
- Fix offers real options for most clashes, and choosing one never removes
  a track unless Kris chose to replace.
- Genres start from the picks, can be removed, and Kris can see what
  genres exist without guessing.

## Non-goals

- Changing how a transition is rated (`rateJoin`, the 3% and 6% tempo
  steps, the Camelot rules).
- Tempo and key for the tracks no source knows.
- Redesigning the page layout.

## Anti-goals

- A set that reads clean because tracks with unknown tempo or key were
  slipped in. "Can't be judged" is not clean.
- A build that drops one of Kris's picks.
- A build noticeably slower than today (about 70 seconds), or one that
  fails when the LLM is unavailable.

## Approaches

1. **Code builds the chain, the LLM names and annotates it (chosen).**
   Selection and order become a search over a large pool for a run where
   every neighbour pair is clean or a lift, passing through the picks,
   preferring higher vibe score and a sensible energy shape. The LLM gets
   the finished order and writes the title, the narrative and the notes.
   Enforces the rule, is testable without a network, and makes the LLM
   call smaller. Costs the LLM's say over which tracks are in.
2. **LLM picks from a bigger pool, code repairs clashes.** Keeps the LLM's
   taste, but with 95% of pairs clashing the repair would replace most of
   what it picked. Two selectors fighting.
3. **Keep the build, only widen what Fix can draw on.** Smallest change,
   but leaves Kris fixing 14 transitions by hand each time.

Kris approved the direction (mixing-first selection, Fix over the whole
library, "put between" as the default, genres from the picks) on
2026-12-02.

## Design

### 1. Building the set

- **Pool.** Every track in the database that passes the shape filters,
  has both tempo and key, and is not excluded, with its vibe score. Not
  capped at a set's worth. A track Kris has played counts as library; one
  never played (left behind by an earlier discovery or import) counts as
  "new to you", is labelled that way, and is not used by the "familiar"
  preset. *(My call.)* A freshly discovered track with no vibe score
  ranks as the middle of the pool. *(My call.)* Discovery tracks join the pool once their tempo and key are
  looked up; a discovery track without both stays out of the set.
- **Chain.** A pure function, given the picks, the pool and the duration
  window, returns an ordered set in which:
  - every pick appears exactly once;
  - each neighbour pair rates clean or lift wherever that is achievable;
  - total length lands in the duration window;
  - among runs that satisfy the above, higher vibe score is preferred, one
    artist is not clumped, and energy follows a build, peak and comedown
    as far as it can. These are tie-breakers. They never buy a clash.
- **Best effort at scale.** On small inputs the search is exact (tests
  prove no clash when a clean run exists, and the fewest otherwise). On
  the full pool it is a bounded search and may miss a cleaner run. The
  page never claims the result is the minimum. *(My call.)*
- **Stepping outside the genres** (Kris's ruling, 2026-12-02). "Only
  these genres" is a preference the build gives up before it accepts a
  clash. The search first uses tracks inside the listed genres. Where a
  transition cannot be made clean with those, it may use a track from
  outside them, as few as it needs. Each such track is labelled "outside
  your genres" in the set. "Never these genres", popularity and the
  excluded list are never relaxed.
- **When a clean run is still not found** (picks that nothing connects)
  it returns the run with the fewest clashes it found, and the page says
  so in one line above the set.
- **Picks without tempo or key** stay in. The transitions beside them read
  "can't be judged", as today. Nothing else without data is chosen.
- **Discovery share** (Kris's ruling, 2026-12-02). The preset's share
  (0, 30%, 60%) becomes "up to": the chain prefers "new to you" tracks
  that have data until the share is reached, and never accepts a clash to
  get there. A typical set will carry one to three. Finding many more new
  candidates per build is a possible later project, not this one.
- **The LLM** receives the final order and returns title, narrative, a
  placement note per track and a note per transition. It cannot change
  the tracks or the order. If it fails, the set still comes back, with no
  notes and no title, and the existing fallback notice. *(My call: the
  title falls back to the dated default the push dialog already uses.)*
- **On the page.** The built order is shown as returned; it is no longer
  re-smoothed on arrival. "Smooth the order" stays for after hand edits.
- **Spares** are no longer returned or saved. Fix and the row "swap" both
  search the library (below). A saved page state that still holds spares
  loads normally and ignores them.

### 2. Fix

- **Where suggestions come from.** A new owner-only request: given the
  set, the transition and the kind of fix, it returns library tracks that
  would make the transitions on both sides clean or a lift, best vibe
  score first, respecting the shape filters and the excluded list.
- **Kinds of fix, in this order:** "Add a track between" (the default),
  "Replace <incoming>", "Replace <outgoing>". The chosen kind is stated in
  the heading above the list ("Add one of these between A and B",
  "Replace B with one of these") so the consequence is readable before
  clicking.
- **Nothing fits.** If no track in the filtered library works, the search
  repeats without the genre filters and labels those results "outside
  your genres". If that is empty too, the panel says so and names the two
  remaining moves: move one of the tracks, or remove one.
- **Loading and failure.** The panel shows that it is looking, and a
  failed request reads as a failure with a retry, never as "nothing fits".
- **Undo.** Every fix, and the row "swap", gets the same Undo that remove
  has.
- The row "swap" uses the same library-wide source but keeps its current
  behaviour of showing the best five with their ratings, weak ones
  included, so it is never empty. *(My call.)*

### 3. Genres

- **Genres reach the page.** Track search results, picked tracks and set
  tracks carry the genres of their artists. Search rows show them.
- **Starting from the picks.** "Only these genres" fills with the genres
  of the picked tracks' artists, as removable chips. It follows the picks
  (adding a pick adds its genres, removing a pick removes genres no other
  pick has) until Kris edits the list by hand. After that it is Kris's
  list, with a "Use my picks' genres" action to go back. Picks with no
  genre data contribute nothing; if no pick has a genre the list stays
  empty and the build uses all genres.
- **Finding a genre.** Typing in either genre field suggests genres that
  exist in the library, with how many tracks each has, matching on any
  part of the name ("house" suggests "melodic house", "jazz house").
  Free text that matches no genre is not accepted.
- **What "only these" means.** Unchanged: a track passes if any of its
  artists has any listed genre. Tracks with no genre data (30% of the
  library) count as outside the list. The summary line says how many
  tracks the current shape leaves to build from.
- **Discovery tracks** are held to the same genre filters when their
  artist's genres are known, and pass when they are not. *(My call.)*
- A saved page state from before this change keeps its genre lists and is
  treated as hand-edited.

## Left to the builder

- The search itself (beam, depth-first with backtracking, or other), as
  long as it is deterministic for the same input and returns within a few
  seconds on a pool of 5,000.
- How vibe score, artist spacing and energy shape are weighed against
  each other.
- Route names, module names, response shapes, and whether `rankCandidates`
  is extended or wrapped.
- How genres are attached in SQL, and caching of the genre list.
- Exact wording, within the rules above.

## Checks

- Unit tests for the chain builder: picks always present; no clash when a
  clean run exists; fewest clashes when it does not; duration window;
  tracks without data never chosen; outside-genre tracks used only when
  the inside ones cannot make a transition clean, and never a denied
  genre; deterministic.
- Unit tests for the fix search ranking and the genre prefill rules
  (follow picks, stop on hand edit, reset).
- Three real builds afterwards (no genre limit, picks' genres, one narrow
  genre): clash count and build time, reported to Kris.
- In the browser: fix a clash each of the three ways and undo each.
