# Tempo and key coverage: design

Date: 2026-12-01. Status: awaiting approval. Size: a small change.

## Intent

The curate page rates each transition from the tempo and key of the two
tracks. A rating needs both values on both tracks. Today too few tracks
have them, so most transitions read "can't be judged" and the page cannot
do its job: helping Kris order a set so Spotify's mix feature blends it.

## Where things stand (measured 2026-12-01)

7,441 tracks. 2,508 have a tempo (34%), 1,957 have a key (26%).

| Gap | Tracks | Cause |
|---|---|---|
| Never looked up | 2,154 | Added since July. Lookup only runs when `POST /api/curation/enrich/mix` is called by hand. |
| Looked up, nothing found | 2,779 | GetSongBPM and Deezer do not know them. They are stamped `mix_checked_at` and never retried. |
| Tempo, no key | 549 | Deezer returns tempo only. |
| "New to you" tracks in a set | every build | `buildPool` gives discovered tracks `bpm: null, camelotKey: null`; they are never looked up. |

## Goals

- Tempo and key on roughly 70% or more of the library, measured before
  and after with the same query.
- New tracks get looked up without anyone asking.
- "New to you" tracks in a built set carry tempo and key when a source
  knows them.

## Non-goals

- Analysing audio for tracks no source knows.
- Re-checking or correcting values already stored, including the cases
  where sources disagree.
- Any change to how transitions are rated or shown.

## Anti-goals

- Overwriting a stored tempo or key with a different one.
- Making a set build noticeably slower or able to fail because a lookup
  source is down.

## Approaches

1. **Add ReccoBeats as a third source (chosen).** A free service, no key,
   that takes Spotify track ids, 40 per request:
   `GET https://api.reccobeats.com/v1/audio-features?ids=<id>,<id>…`.
   Each item carries `href` (the Spotify track URL, used to match it back
   to a track), `tempo`, `key` (0 to 11, C = 0) and `mode` (1 major,
   0 minor). Tested on samples from this library: it had tempo and key
   for 94 of 160 tracks the current sources missed and 52 of 80 never
   looked up. Against values already stored it gave a tempo within 3% on
   84 of 97 and the same key on 83 of 97. Looked up by id, so no
   name-matching errors, and a whole set's worth fits in one request.
2. **Spotify's own audio features.** Closed to new apps in late 2024; not
   tested for this app. Not pursued because access can't be relied on.
3. **AcousticBrainz.** Stopped updating in 2022 and needs a MusicBrainz id
   lookup per track first. More work for an older, smaller catalogue.
4. **Analyse 30-second previews.** The only route for tracks nobody has
   data on, but a much larger build. Left for later if the remainder
   matters after this.

Kris approved approach 1 with the scope below on 2026-12-01.

## Design

1. **The source.** A new lookup that takes Spotify track ids and returns
   tempo and Camelot key per id. Tempo passes the existing 40 to 220
   sanity range. Key and mode convert to Camelot through the existing
   `lib/curation/mix/camelot.ts`. A track the service does not return, or
   returns with no usable tempo and key, counts as "nothing found".
   `mix_source` records `reccobeats` for a row it filled.
2. **Fill blanks only.** For each track, a missing tempo or a missing key
   is filled; a stored value is never replaced. A row with a Deezer tempo
   and a ReccoBeats key keeps the Deezer tempo.
3. **Backfill.** One run over every track missing a tempo or a key,
   including rows already stamped as checked. Started by hand through the
   existing owner-only enrich route (a new mode on it, or a sibling
   route). It reports how many rows it considered and how many it filled,
   stops cleanly on a rate limit, and can be run again safely.
4. **Keep up automatically.** The hourly history sync ends by looking up
   tracks that have never been checked, a bounded batch per run.
   ReccoBeats first, since it is one request per 40 tracks; the existing
   GetSongBPM and Deezer lookup runs on what it leaves, under the same
   cap. A lookup failure never fails the sync.
5. **During a build.** After discovered tracks are resolved and before
   the set is ordered, tracks in the pool with no tempo or key are looked
   up through ReccoBeats in one batched call, stored, and used in the
   pool. If the call fails or takes longer than a few seconds the build
   carries on without it. A discovered track that is already in the
   library with tempo and key keeps them.
6. **Imports.** A track added from Spotify search tries ReccoBeats for
   whatever the current lookup left blank.

## Left to the builder

- Module and function names, and whether the backfill is a mode of the
  existing route or its own.
- Batch caps and pauses between requests; be polite to a free service.
- The exact timeout in a build.
- How the three sources share code in `lib/curation/mix/sources.ts`.

## Checks

- Unit tests for parsing a ReccoBeats response, the key and mode to
  Camelot mapping, and the fill-blanks-only merge.
- Coverage counts before and after the backfill, reported to Kris.
- One real build afterwards: count how many transitions get a rating.
