# Design decisions

Why things are the way they are, where reading the code once would not tell
you. For _what_ exists, see the [Architecture reference](../reference/architecture.md).

## Why a PWA instead of a native app

The app has to run on the phone in your hand while you walk, take a file from
the e-mail app, and show a map. An installable progressive web app does all
three on Android (the Web Share Target puts it in the share sheet once
installed) and the first and third on iOS, from one codebase, with no store
review, no signing keys, and free hosting on GitHub Pages. A native app would
add a second toolchain per platform for the one thing a PWA cannot do on iOS:
receive a shared file. On iOS the **Import** button covers that.

## Why import only — no scraping, no API

Geocaching.com's terms of use forbid automated access to the site (scrapers,
bots, anything that logs in on the user's behalf), and its official API is
available only to licensed partner applications, not to a hobby project. A
**Pocket Query** is the sanctioned way for a Premium member to take their own
search results away as a file, and every major geocaching tool (GSAK, Locus,
c:geo, Cachly) reads and writes the same GPX format. So the app reads files
the user downloaded and nothing else: no credentials ever pass through it,
nothing can break when the site changes its HTML, and there is nothing to
rate-limit or ban. This is a hard rule in [CLAUDE.md](../../CLAUDE.md), not a
v1 shortcut.

The same rule decides how a walk is logged: the app never logs anything on
the user's behalf. It writes the finds and DNFs as **field notes**
(`geocache_visits.txt`), the format geocaching.com's own **Drafts** upload
reads, and the user uploads the file themselves. A trail leaves the app the
same way, as a GPX file for another navigation app.

## Why e-mail or download, and the 1,000-cache ceiling

A Pocket Query returns at most 1,000 caches. Results up to 500 caches are also
e-mailed as an attachment; larger ones are only offered as a download on the
Pocket Queries page. The app therefore takes both routes the same way — a
`.zip` or `.gpx` from the file picker or the share sheet — and merges several
imports, so an area larger than one query is covered by several neighbouring
queries. The user guide recommends Traditional-only queries: power trails are
made of Traditionals, and a smaller file imports faster on a phone.

## Why everything stays in the browser

There is no account to protect and no server to breach: the imported caches,
the settings, the caches marked found and the walk in progress live in
IndexedDB (through idb-keyval, the smallest wrapper that does the job), the
language in `localStorage`. A re-import brings lost caches back, but not the
caches marked found or ignored in the app, nor a walk in progress: those are
in no Pocket Query. So after an import of the user's own files the app asks
the browser to keep its data when the device runs short of space
(`navigator.storage.persist()`), then because there is something to lose and
Firefox shows a prompt, which belongs after an action of the user's, not on
page load. The answer changes nothing: without it the storage stays best
effort. The
privacy guarantee is enforced, not promised: the CSP's `connect-src` names
only the app's own origin and the opt-in routing server, and the browser suite
fails on any request to another origin. Map tiles come from outside, and a
tile URL reveals only the area being viewed. The routing server is contacted
only after the user turns walking routes on (next section).

## Why walking only, with opt-in walking routes over a detour factor

The app plans walks, not drives: power trails along forest paths and field
tracks are what it is for. By default a straight-line distance multiplied by a
**detour factor** (default 1.3, a common rule of thumb for footpaths) ranks
trails and estimates time: private, instant, and good enough where paths run
between the caches.

It fails where they don't: two caches 80 m apart on either side of a motorway,
a river or a railway are one trail to a straight line, and a 2 km walk to the
next bridge on foot. Shipping a routing graph is far too large for a static
site, so the app asks a router, and only once the user opts in, because that
sends the trail caches' coordinates to a third party:

- **Which router.** FOSSGIS's public OSRM server, foot profile
  (`routing.openstreetmap.de/routed-foot`). It needs no key (a static site
  cannot keep one secret), sends CORS headers (openstreetmap.org calls it from
  the browser), and its `table` service answers every pair among up to 100
  points in one request, `null` where no path joins them. Valhalla's public
  matrix limits are stricter and unpublished; BRouter has no matrix. Keyed
  services (GraphHopper, openrouteservice) would need a backend.
- **Within its policy.** At most one request a second, batches of 50 caches,
  at most 60 requests a visit, distances kept in IndexedDB so a request goes
  out only while a pair in it is unknown, attribution and a "fix the map"
  link beside the trails. The limits and the request decisions live in pure
  functions (`lib/routing/requestPolicy.ts`) under mutation testing, not in
  the hook.
- **When a request fails.** Outdoors a dead spot is normal and an installed
  app stays open for days, so a failure must not end the check. The same batch
  is asked again after 5, 20 and 80 seconds, then not until the browser is
  back online or the user turns routes off and on: a server that is down is
  not kept busy by phones in pockets. Each try counts as one of the visit's
  60, and a `Retry-After` the browser lets the app read is always waited out.
- **What gets asked, in which order.** Every link first: each pair of caches
  close enough to link, in a group big enough for a trail, found through the
  spatial grid rather than all pairs. Leaving any link on its estimate could
  keep both banks of a river one trail. Trail legs come last, the ways back
  among them, because the links may still split the trails. One request
  answers 1,225 pairs, so the pairs are packed greedily: a batch starts at
  the best trail and takes whichever cache closes the most open pairs, then
  goes on with the next best trail, so small trails share a request, and the
  trails at the top of the list are checked long before the cap. The best
  trail is the one with the most caches per hour, not the sort the user
  chose, so a new sort never changes what is asked. A batch with places left
  takes the nearest other caches of those groups: a routed leg longer than
  its estimate shifts the order to a neighbouring leg, and asking for each of
  those alone makes a long tail of tiny requests. A pair once routed is never
  asked for again, so marking a cache found needs no new links; in a group
  long enough for several walks it can shift where they are cut, and then the
  new legs and ways back are asked for.
- **Off the urgent render.** Planning runs the link, order and split stages
  again, as long as finding the trails itself; it runs in a deferred render
  like `useTrails`, and a request is named by its URL, so a found mark that
  leaves the first batch as it was neither waits for the planner nor re-sends
  that batch. A request once sent is never thrown away for newer input: the
  server has done the work; only turning routes off, leaving the page or
  Clear all data drops it.
- **Not during a walk.** Every find changes which trails are left, and in a
  2D area the order with them, so each could start a search that holds up a
  phone in the hand, and new requests, for a trail list that is not on
  screen. The trails and the planning keep the marks from the walk's start
  and catch up once at its end.
- **What a route changes.** Trail finding still links caches closer than
  `maxGapMeters` in a straight line; a routed gap longer than
  `2 × maxGapMeters × detourFactor` (or unroutable) is a barrier and does not
  link. Each leg of a walk and its way back counts its routed distance where
  known, else the straight line times the detour factor, so walk splitting,
  time and caches per hour follow real paths. The walking order follows the
  routed legs too: a straight-line order zig-zags across a canal, each
  crossing then a detour to a bridge, and the walk splits into fragments.
  Ordered by legs, it goes along each bank and crosses on the bridges, and it
  is never a longer walk than the straight-line order. Until any leg is
  routed the order is the straight-line one, exactly as without routes.
- **The way to the path counts.** OSRM measures from the point on the path
  nearest to each cache, not from the cache. Caches lie off the path, so its
  figure alone comes out shorter than the straight line, and caches that meet
  the path at one spot would be 0 m apart. The straight way from both caches
  to the path is added, together at most the straight line between them: where
  the nearest mapped path is far off, the caches are not all cut apart for a
  path the map lacks, while a real detour still counts as a barrier.
- **Determinism.** `findTrails` takes the routed distances as an input, so
  the same distances give the same trails; only the hook that fetches them is
  asynchronous.

## Why a newer run of a query replaces its caches

A Pocket Query run leaves out what was archived, disabled or found online
since the last one. A plain union would keep those caches forever, and a walk
would lead to a cache that is gone. Replacing everything on each import
would break the other half of the import story: several queries side by side
for an area larger than 1,000 caches. So each cache remembers the queries that
delivered it, named after the GPX file, which for a Pocket Query is its
stable number, and a query imported again replaces only its own caches. The
name comes from the GPX file rather than the zip, because a browser renames
a repeated download (`26071826 (1).zip`) but never what is inside it. Caches
stored before sources were kept cannot be attributed to a query, so they stay
rather than vanish on a guess.

The bundled sample is no query of the user's, so it does not stay beside
one: its invented trails would rank among the real ones. It goes with the
first import that brings any other cache.

## Why connected components on a grid instead of DBSCAN

A power trail is "caches each within a short walk of the next". That is
exactly a connected component of the graph that links caches closer than
`maxGapMeters`, which has one parameter the user understands ("largest gap")
instead of DBSCAN's two (radius and density) whose interplay nobody can
predict. Components need no noise handling: a lone cache is a component of
one and is dropped by `minCaches`. Neighbours are found through a uniform grid
of cells `maxGapMeters` wide — each cache compares only with the 3×3 cells
around it — so linking is near-linear and 10,000 caches stay fast on a phone,
where all-pairs would be 50 million distance computations.

## Why an open path, 2-opt, and the best cut along it

A trail is walked once, start to end, so each component is ordered as an
**open path**: start at an extreme point (an end of the chain), extend by
nearest neighbour, then improve with **2-opt with free endpoints** (reverse
segments while that shortens the path) and **swaps of neighbouring stretches**
(exchange two, repair around them with 2-opt, keep it only if shorter). Nearest
neighbour alone leaves crossings that 2-opt removes; 2-opt alone leaves side
branches and corners of a grid for a long way back, on average 4–6 % over the
best known order for 100 to 300 caches and over 20 % on trails with many side
branches, where the swaps come within about 0.5 %. Anything heavier
(Lin–Kernighan, exact TSP) buys little beyond that. 2-opt looks only at moves
that join a cache to one of its nearest, so it finishes even on the largest
group, where measuring every move ran out of its budget near the start. The
swaps follow a fixed sequence, and all of it has a fixed cap — a count, never a
time limit — so the result is deterministic and testable. Looking only at the
nearest has a price: where more caches than that share one spot or a very
tight cluster, an order can come out a little longer than it could be.
Nearest neighbour compares a cache only with those a sweep from west to east
meets before they are farther east or west than the nearest so far, which is
the same answer as all pairs at a fraction of the work, under its own count
cap.

Long chains are then **cut along the order** into walks that fit
`maxWalkKilometers` including the walk back to the start, which is how people
actually walk long trails: one section per outing. Filling each walk to the
limit from the first cache on is simpler, but leaves a rest too small for a
trail that a slightly earlier cut would have saved, and cuts wherever the
limit runs out, not at the longest gap. So the cut is found by a dynamic
programme, which weighs the cuts in near-linear, counted work: the most
caches in the fewest walks, then the least walking. Another walk must add more
than half of `minCaches`: a chain of 26 with room for 25 stays one good walk
and leaves one cache out, rather than becoming 16 and 10.

## Why a cap on caches per import, and no Web Worker

Trail finding runs on the main thread, on every launch, over everything
stored. The ordering is the costly part: improving is capped per group, nearest
neighbour is a sweep, but the whole still grows with the import. So an import
holds at most 20,000 caches (twenty full Pocket Queries), which keeps a
start-up trail search within the budget `findTrails.performance.test.ts`
measures, and a file past it is refused with a message, not silently
trimmed. The cap is per import, not on everything stored: separate imports of
different queries add up, since a stored total would make an import depend
on what earlier ones left, and a newer run of a query still replaces its own
caches. Moving trail finding into a Web Worker would free the main thread
whatever the size, but it adds a second bundle, a message protocol and a
loading state for every result; that is a design change of its own, not a
bound on work.

## Why round trips are opt-in, and cut as round trips

A walk is already scored with its way back, but in an open order that way
back is a long walk past caches already found, and the car is at the start.
**Round trips only** reorders each walk so it ends next to where it starts,
then starts it just after its shortest leg. The shortest tour alone is not
enough: along a road, walking all the way out and kilometres straight back
past caches already found is exactly as short as going out on every other
cache and back on the rest, and only the second is a round trip anyone wants.
So a leg's metres beyond the longest way back count twice, and the search
starts from whichever of the two is cheaper.

The cut along the order already measures each piece as the cheaper of the
two, so every round trip fits `maxWalkKilometers` and the time without being
closed, shortened and closed again. Filling walks from the first cache on,
closing each and dropping caches until it fits kept 1–2 % fewer caches over
ten shapes of trail and took twice as long; cutting by out and back alone kept
0.2 % more, but in 10 % more and shorter walks. The setting also limits the
way back itself, and walks that cannot meet it are dropped. It is off by
default so the open walks people know, starting at one end of a chain, stay as
they are.

## Why the time you have re-cuts the trails instead of filtering them

"How much can I do in the 90 minutes I have?" is the question at the
trailhead. A filter that hides every trail longer than that answers it badly:
a long chain, the best one around, disappears instead of offering a piece of
itself. So the time is a second limit on the cut, beside
`maxWalkKilometers`: each walk, its way back included, must also fit the
time, by the same estimate the trail shows. An hour often holds no walk of
`minCaches`, though the chain clearly is a power trail; only then may its
pieces hold half as many, so that a short outing still gets an offer, while
wherever a full walk fits nothing smaller crowds the list, and no time offers
a piece of a chain that makes no trail without one. The time is a
choice in the trail list, not a trail setting, because it changes with every
outing: it is kept for the visit only and not stored. A walk already started
does not depend on it. It replaces the earlier fixed "≤ 2 h" filter, which it
covers.

## Why caches close by are only some types, beside their nearest trail cache

A trail is linked from the caches the settings allow, so a Traditional of
terrain 3 thirty metres off it, or a few caches left over from the split, are
invisible though they are on the way. Offering them is cheap: they are the
caches on no trail within the largest gap of one of the trail's caches,
found through the same grid as the linking. Only types found at their listed
coordinates are offered: a Mystery's or a Wherigo's listed point is not the
cache, a Multi's final is somewhere else, an Event has a date. Each is
fetched in the gap before or after its nearest trail cache, wherever it adds
least. That never reorders the trail, and the walk keeps starting and ending
on the trail, so starting at the nearest end still works. Always going there
and back from the nearest trail cache was simpler, but the walk then passed a
cache lying before it, came back for it and showed a detour it did not walk.
Over 80 generated walks with six or seven caches within 60 m of the path, it
showed 1032 m a walk and walked 604 m; the slots beside the nearest trail
cache walk 321 m, as few as trying every gap of the trail. The detour shown
for one cache is what the walk grows by with it alone; the sum below the list
is the walk with all of them, often less.

A cache the walking routes put across a river or a motorway is not offered,
from any trail cache beyond the barrier: those routes split it off the trail
in the first place. This only covers routes the trail search asked for. Caches
a setting leaves out are not routed for their own sake, as only trail caches'
coordinates may leave the device, so those can still be offered across a
barrier nobody asked about.

## Why sunset is worked out on the device

Whether a walk ends in the dark only needs the date and the trail's position:
the sunrise equation gives sunrise and sunset to within a few minutes, which
is all a "back around" estimate deserves. A sun-times service would send the
trail's position away for no gain, and a library would be a dependency for
fifty lines. The time now is read in the component, never in `lib/`, so the
calculation stays deterministic.

A card in the list says "After dark" only for a walk that starts in daylight
and runs past sunset. Trails are often picked the evening before, when every
walk started now would be in the dark: a mark on every card tells no trail from
another, and what the planner needs is when to start tomorrow, which the trail
view says.

## Why there is no map download for offline use

OpenStreetMap's tile usage policy names "download for offline" and "save
area" features as prohibited: only tiles the user is looking at may be
fetched, so the app keeps just those (see why the service worker is
hand-written). Offline maps would need a provider that allows prefetching, or
self-hosted tiles: a change of what the app talks to, not a feature on top.

## Why trails are sorted by caches per hour

The point of a power trail is a high find rate for the time spent. Caches per
hour (walking time plus a fixed time per cache) ranks a dense short loop above
a long sparse one, and ties go to the larger trail, then to the stable `id`,
so the list never reshuffles between runs.

## Why Back closes a layer through a close watcher

On Android, Back is the way out of a dialog, a cache or a trail. It is a close
request: the browser asks the page's newest `CloseWatcher` first and goes back
in the history, out of this one-page app, only when there is none. An entry in
the history for every view would do the same with more to go wrong: it has to
be taken out again when a view closes by its button, it survives a reload that
the open view does not, and it shares the history with Next's router and the
share launch. A close watcher is gone with its view, and a browser without it
behaves as before.

It also makes Escape go back one view on a desktop, as it closes a dialog. A
walk has no watcher: it is saved as it goes, so leaving the app loses nothing
of it, and Back must not end it.

## Why German is the default locale

The project and most of its first users are German-speaking geocachers, as in
CollectionBuddy. English is complete, chosen automatically for an English
browser, and switchable; every string exists in both dictionaries, enforced
by the parity test.

## Why a Next.js static export

To share one toolchain, one set of conventions and one test strategy with
CollectionBuddy: Next.js App Router with `output: 'export'`, React, Tailwind,
Vitest, Playwright, Stryker, the same lint and architecture checks, deployed
the same way to GitHub Pages under a base path. A static export has no server
runtime, which is exactly this app's shape; nothing Next.js does at request
time is needed.

## Why the service worker is hand-written

The worker has four small jobs — cache the shell per build, delete old
builds' caches, keep the map tiles viewed, receive shared files — and each is
a few lines of the Cache API. A generated worker (Workbox and friends) would
add a build plugin and a configuration layer larger than the worker itself;
the one thing it needs from the build, the list of hashed assets to precache,
is a short Next.js adapter whose `onBuildComplete` runs at the end of every
`next build`, so no way of building can leave the list out (a separate step
after the build could be skipped, and the worker would then fail to install
without a word). Its decision functions are kept as small named functions so
`sw.test.ts`, `sw.strategies.test.ts`, `sw.tiles.test.ts` and
`sw.lifecycle.test.ts` can extract
and test them from the source text; shell caches are prefixed `powertrailbuddy-shell-` so the
cleanup can never delete the `powertrailbuddy-shared-files` cache a share is
waiting in, or the `powertrailbuddy-tiles` cache.

The shell is network-first so a deploy reaches users at once, but with a
three-second limit: on one bar of signal a request neither answers nor
fails for tens of seconds, and the walk the app exists for starts exactly
there. The network's answer is never stored: after a deploy it is the next
build's page, whose chunks the old build's cache lacks, and an offline start
from it would never hydrate. A `429` or `5xx` from the host counts as no
answer too: the whole app is on the device, so an outage at the host need not
be one for the walker. A build's own install is the only writer of its
shell cache, and that install already holds the page.

A new worker still takes over at once (`skipWaiting`), since Pages serves only
the new build and waiting for every window to close can take days on an
installed app. What an open page of the previous build still needs, the
lazily loaded map chunk and fonts, stays reachable because the install keeps
the cache of the worker it replaces (read from the registration's `active`
worker, so no record of the build order is kept) and deletes only older
ones; cache-first looks in every shell cache of this app. Dropping
`skipWaiting` instead would need a reload prompt and would leave the old
build running until every window closed.

Cache-first never searches the whole origin's caches: on GitHub Pages every
project site of an account shares one `github.io` origin, so a sibling app's
cache holding one of this app's URLs would otherwise be served as this app's
script. The restriction is by name, so it stops accidents and blunt
injection, not a sibling that writes into `powertrailbuddy-shell-*` itself;
such an app can already read this app's IndexedDB and its `lang` key, and its
scripts count as `'self'` under this app's CSP. That residue is inherent to
the shared origin, and deploying under a custom domain (`PAGES_BASE_URL`)
removes it ([risk model](../reference/risk-model.md)).

Tiles are the opposite trade: cache-first for a week, because a map a
few days old is as good for a walk and every tile not fetched is load off
OpenStreetMap's volunteer-run servers. A tile older than that is still shown
at once and fetched again behind it: waiting for the network would leave the
map blank on the weak signal of a walk planned eight days ago, at the price
of showing the old tile once more. To spare those servers too, the map fetches
tiles only for the zoom a pinch ends at, not each level it passes, and keeps
up to 5,000 of them. Only tiles already viewed are kept, since the tile usage
policy forbids downloading an area in advance.

## Why there is only a light theme

The map is most of the screen, and OpenStreetMap's standard tiles are light.
A dark header, panel and bottom sheet around a bright map read as two apps
glued together and make the map look glaring, while dark tiles would mean a
second tile server, against the one-outside-request rule. So `globals.css`
defines one light palette (forest green for trails and actions, orange for the
walk's current target), `layout.tsx` declares `color-scheme: light` and one
`theme-color`, and nothing reacts to `prefers-color-scheme`.

## Why the header looks like the other nobuddyorg apps

PowerTrailBuddy is one of a family of Buddy apps (CollectionBuddy, BikeBuddy,
FairBuddy and others) that share one mark, so a user recognises the family:
a flat amber icon with a thick dark-brown outline (here a geocache box with a
lightning bolt at the end of a dotted trail, `web/public/logo.svg`), and a
wordmark in Archivo bold with an ink rule under the first word and "Buddy" in
the shared brand orange (`--brand-accent`). Archivo comes through
`next/font`, which self-hosts the files at build time, so the CSP's
`font-src 'self'` and the one-outside-request rule still hold, and the
service worker precaches the font with the rest of the bundle. After changing
`logo.svg`, `node scripts/make-icons.mjs` regenerates the PNG icons.

## Why mutation testing is scoped to a list of files

The value of the app is in pure logic — the parser, the geometry, the trail
finder, the walk state — and a wrong answer there looks exactly like a right
one. Mutation testing proves the tests would notice. It runs on the files in
`web/mutation-targets.mjs`, the same list that gets a 100% per-file coverage
floor, and never on rendering code, where mutants are near-equivalent by the
thousand ([TEST_STRATEGY.md](../../TEST_STRATEGY.md) §11). The service worker
is mutated too, from a list of its own: its tests evaluate the script's text,
so V8 coverage cannot see it and mutation is its only gate.

## Why Dependabot auto-merges only dev-only lockfile changes

`auto-merge.yml` merges a Dependabot patch or minor bump without review, so
whatever it merges must never reach the shipped bundle. `package.json`'s
`devDependencies` does not guarantee that by itself; three things together do:

- **Everything `next build` runs is in `dependencies`**: `next`, `typescript`,
  `tailwindcss` and `@tailwindcss/postcss`, so the lockfile marks neither them
  nor what they pull in `dev: true`. A package the build loads (a PostCSS
  plugin, a Next plugin, a loader) goes there too.
- **`setup-web` installs with `--ignore-scripts`**, in CI and in the deploy
  build alike, so no package's lifecycle script can rewrite `node_modules`
  before the build.
- **The gate reads the lockfile, not the manifest.** A dev bump can also move
  a transitive package the build shares, such as `postcss`, so the workflow
  merges only when every entry the pull request adds or changes in
  `package-lock.json` is `dev: true`; anything else waits for review.

A major, a runtime dependency, a GitHub Action and a pre-commit hook never
merge this way. The groups in `.github/dependabot.yml` follow the rule: a
grouped pull request reports its highest update type, and `direct:production`
as soon as one member is a runtime dependency, so dev and runtime bumps are
grouped apart, and packages that only work together (`vitest`, `next`,
`react`, `tailwindcss`, Stryker) each form a group. The seven-day cooldown and
the required checks apply on top; neither would catch a release that only
injects code into the bundle.

The merge runs with `GITHUB_TOKEN`, and a push made with it starts no
workflow, so the hourly `catch-up-ci` job dispatches CI on `main`'s tip when
no push or dispatch run exists for it. A run dispatched that way starts no
`workflow_run`, so the deploy does not follow it. The bump itself leaves the
bundle unchanged, but the tip can carry more than the bump: CI takes about two
hours, and a bot merge that lands while it still runs on an earlier merge
moves the tip, so that merge's deploy is skipped as superseded. That left a
map fix off the live site for a day (#92 behind #90). `pages-deploy.yml`
therefore sweeps hourly too and deploys a tip that CI has passed on and that
no run has tried to deploy; a failed deploy is not retried by the sweep.

## npm audit: what's accepted

`web/package-lock.json` was seeded from CollectionBuddy's lockfile so both
projects resolve the same versions of the shared toolchain, and carries the
same `overrides`. `npm audit` reports advisories in build- and test-time
tooling (e.g. `braces`, `compression` through `serve`, `sharp`,
`source-map-js`); none of them ships in the static bundle. They are fixed with
targeted `overrides` as patched versions land, never with
`npm audit fix --force`.
