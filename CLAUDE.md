# CLAUDE.md: Tasting Log

> **Read `~/app-kit/APPS.md` first** (on the owner's Mac): how the apps connect, one session per app,
> privacy and token rules. Update it if a change alters how apps connect.

Vanilla-JS PWA: one short card per dish, wine or spirit, with small photo copies. It replaced a note, so it
is the only record: never suggest keeping both. Each week Claude reads the new entries and writes the next focus.

## Files
- `index.html`: the app. Tabs: Add · Log · Compare · Learn · More. One bare inline `<script>`; other script tags carry an id.
- `sw.js` (network first; icons and title font cache first; clears only `tl-` caches), `manifest.json`, icons.
- `test-logic.js`: no browser, fake GitHub. `test-browser.js`: real headless Chrome, seven parts.

## Rules on every change
1. Bump two markers together: `BUILD` in index.html and `CACHE` in sw.js. The checks compare them.
2. Run `node test-logic.js` and `node test-browser.js photos`, `flow`, `mark`, `map`, `boxes`, `screens`, `offline` (they can run side by
   side). All must print ALL GREEN. `screens <folder>` also saves pictures of every screen in both themes.
3. **Public code: made-up data only.** No names, real places, real entries or photos, also not in tests, comments
   or commit messages. Import files are git-ignored; keep them outside this folder anyway.
4. Personal App Kit (`~/app-kit/DESIGN.md`). Accent: olive, domain `taste`, defined in this app only
   (light `#5C6118` / soft `#EDEFD6`, dark `#C5CB78` / soft `#2C2F19`).
5. Never rename the repo once it is live: the address is where the iPhone keeps the data.
6. Publish or push only on the owner's OK.
7. Left out on purpose: streaks, daily reminders, scores out of 100, a Today link, accounts, outside services (one owner-approved exception: the
   Google Maps link below), AI calls.
   Wine headings are general tasting terms in our own words: never copy a wine school's text or suggest a link to one.

## Private data repo: `tasting-log-data`
| File | Written by | Read by |
|---|---|---|
| `tastings.json` | the app | the app (restore, merge), Claude weekly |
| `photos/<id>.jpg` | the app, once each | the app (fetches what the phone lacks), Claude |
| `plan.json` | **Claude only** | the app |

### `plan.json`
Only `v` and `focus` are required.
```json
{ "v": 1, "date": "2027-01-03", "focus": "aroma", "note": "One or two short lines from the weekly review.", "pair": "acidity" }
```
- `focus`: `texture`, `fat`, `balance`, `aroma` or `finish` use the built-in lines. `how` (a list of short lines)
  replaces them; its first line is the one shown on the Add tab. Any other focus needs `how`, and may have a `title`.
- `done`: list of finished focuses. Left out: everything before the current one counts as done.
- `pair`: `acidity`, `tannin` or `climate` marks that wine pair as next and opens it.
- A file the app can't use is ignored: the last good plan stays, and More says so.

### `tastings.json`
`{v:1, app:'tasting-log', savedAt, entries:{id:…}, pairs:{id:…}, deleted:{id:time}}`
- Every entry: `type` (`food` | `wine` | `spirits`), `date`, `upd`, `at` (when first logged), `what`, `where`, `who`, `out` (what stood out),
  `again` (`yes` | `maybe` | `no`), `why`, `star` (`true` = remarkable; left out otherwise), `photos` (ids, in order). Blank fields are left out.
- Food: `aroma`, `bite`, `chew`, `left`, `texture[]`, `balance`, `taste[]`, `finish`.
- Wine: `grape`, `region`, `year`, `price`, `look`, `fam[]`, `smell[]`, `nose`, `sweet`/`acid`/`tannin`/`alcohol`/`body`
  (`low` | `medium` | `high`), `finish` (`short` | `medium` | `long`), `quality` (`simple` | `good` | `very good` | `superb`), `qwhy`.
- Spirits: `kind`, `age`, `strength`, `cask`, `peat`, `water`, `nose`, `palate`, `finish`.
- `pairs`: `{a, b, text, date, upd}`, the one line on "what is the difference to me?".
- Merge: missing items are added, the newer `upd` wins, a removal in `deleted` beats older copies.
  The shape lives in `SCHEMA`: the card, the entry screen, search and Compare are all built from it.

## Photos
- Made on the phone: long edge 1,280px, about 200 KB; a 400px one for lists. `stripJpeg` then cuts every info block
  out of the file, so location and camera data go on any phone.
- IndexedDB `tasting-log`: stores `full`, `thumb`, `meta` (`up` = the repo that has it, `draft` = card not saved yet).
  Bytes are ArrayBuffers, not Blobs. Never put photos in localStorage.
- Only photos from abandoned cards are cleared (`sweep`), and never while saved data is unreadable.
- There is no stored queue: "waiting" is worked out from the entries and `up`, so it can't get lost. One at a time,
  words before photos. A 422 with the same size on GitHub means it already arrived.
- Deleting an entry removes its photos from the phone. The files stay in the private repo and its history.

## GitHub backup
Same pattern as Conversation Coach: 8 s after a change, on leaving the app and on opening. Every push first merges what
GitHub holds. It refuses this app's own repo by name, any public repo, and a `tastings.json` that isn't its own.
The token is only in `tl_gh` on the phone: never in a backup, a file or an address.

## Storage keys
`tl_data` (backed up) · `tl_ui` (cards in progress, search, compare choice) · `tl_plan`, `tl_plan_at` · `tl_gh`, `tl_gh_hash`,
`tl_gh_at` · `tl_theme` · `tl_data_unread` (a copy set aside if `tl_data` can't be read).

## iPhone notes
- Checked in Safari on a simulated iPhone (iOS 27.3): HEIC from the library, sizes, stripped data, draft surviving a reload.
- The tab bar hides while typing: Safari otherwise parks it on top of the keyboard.
- A photo taken with Take photo is not added to the Photos app.

## Writing boxes (v2, 26 Dec 2026)
Every free-text field is a textarea that `grow()` keeps as tall as its words: on drawing, typing, opening A closer look
and turning the phone. Never use a one-line `<input>` for words. `data-one` marks short answers: Return closes the
keyboard, pasted line breaks become spaces. Checked by `node test-browser.js boxes`.

## The mark for remarkable ones (v3, 29 Dec 2026)
One yes/no mark, `star`, the owner's own call. Set on the card (counts on Save) or with one tap on a saved entry.
Log has "Remarkable only", which works together with the kinds and search and stays on until tapped off or a card is saved.
Keep it one mark: no levels, no stars out of five. Checked by `node test-browser.js mark`.

## The map link (v4, 29 Dec 2026)
"Open in Google Maps" under Where on a saved entry: an ordinary search link made from the words in Where. No key, no
extra field, nothing stored, nothing sent until it is tapped. None for home or work. Wrong branch? The owner adds the
area to Where. Checked by `node test-browser.js map`.
