# sample-loader

`sharedSampleLoader(ctx, source, lifetime)` — the `SampleLoader` every smplr
instrument built against an `AudioContext` is handed as its `loader` option. It
shares decoded samples across the instruments of one context, and holds what an
instrument loaded until that instrument's `lifetime` signal aborts (its
dispose).

## Why share

The engine builds one voice manager per **track**, not per instrument. A
two-hand piano score — the most common shape in this app — therefore creates two
`SplendidGrandPiano` instances. Each smplr instrument that is not given a loader
builds a private one and fetches and decodes its samples for itself, so that
score would pay for the shared samples twice. An instrument uses an injected
`loader` verbatim in place of the private one it would have built (`loader`
sits in smplr's own `SMPLR_OPTION_KEYS`, so every instrument factory takes it
even though it is not spelled out in that instrument's own config type).

Only the **loader** is shared. Each instrument keeps its own **scheduler**,
because silencing a track flushes its scheduler queue and a shared one would
flush every other track's queued notes with it.

## Our cache, not smplr's

smplr's `SampleLoader` caches decoded buffers by URL in a plain `Map` that
never evicts. One shared smplr loader per context therefore kept every sample
the tab ever decoded: the Sonata app's `AudioContext` lives as long as its
player (the player scope outlives song changes), so opening piano songs or
transposing one grew the piano toward its whole 561 MB and never shrank.

So the cache is ours (`createSampleCache`): one entry per sample file (keyed by
base, formats and the name's path), refcounted by the loaders holding it. smplr
is used only to fetch and decode one sample, through a fresh smplr loader each
time, whose URL cache dies with it.

- **Held for a lifetime.** `sharedSampleLoader` takes a required `AbortSignal`:
  no instrument can get a loader without saying when it is done. Each
  instrument wrapper aborts it in `dispose()` (and drops its smplr instance,
  which holds the buffers too). A load made after the signal aborted answers but
  holds nothing.
- **Dropped when nobody holds it**, but never while a loader is on its way to
  its first load. The engine re-voices a strip (a transposition, a note edit)
  by disposing its voices and building new ones in the same task; the new
  instrument gets its loader in that task (`sharedSampleLoader` is synchronous)
  but loads only once the smplr chunk's import lands, which in Chrome can be a
  later task. So a loader **claims** the cache from the moment it is handed out
  until its first load or its lifetime's end, and nothing is dropped while a
  claim is open: the samples the old and new ranges share are taken over rather
  than dropped and decoded again. The sweep runs one macrotask after the last
  holder or claim lets go.
- **Joined while in flight.** An entry is written when its decode starts, so two
  tracks created in one reconcile pass decode a shared sample once. The join is
  per SAMPLE: each track loads only the samples under its own notes, so their
  presets differ while their samples overlap.
- **A failure is not remembered.** A sample whose fetch failed (smplr warns and
  answers no buffer) or rejected leaves the cache at once, so the next load
  retries it. A rejection is never swallowed; it reaches every joined caller,
  and the engine renders it as a load error.

A load that injects pre-decoded buffers is passed straight through, uncached.
That exclusion is load-bearing: smplr's `Soundfont` decodes its samples itself
and passes them in as `buffers`, under a preset whose `baseUrl` is empty and
whose sample names are bare note names, so two different patches name the same
samples identically; caching them would give one patch the other's sound.

## Keyed weakly on the context

The engine builds a fresh `AudioContext` per mount, and React StrictMode builds
two. A decoded `AudioBuffer` belongs to the context that decoded it and cannot
be played through another one, so caches are per context, in a
`WeakMap<BaseAudioContext, …>`, and per sample source within it (a source's
storage only reaches its own files). The cache is built synchronously; only
smplr's decoder behind it is reached through the dynamic import, which keeps
the chunk off the eager plugin-boot wave.

## Loading only what is played

A decoded sample is uncompressed PCM in native memory (float32, stereo, at the
context's rate) — never in the JS heap, so heap snapshots do not show it. The
whole grand piano decodes to ~561 MB at 48 kHz, one General MIDI soundfont patch
to ~107 MB. A song whose 18 tracks each decoded their instrument whole held
2.7 GB in its tab (report-1796145000-rqmo8a) while those tracks played 4–69
distinct pitches each.

So `createVoices` takes a `VoiceRange` (instruments contract: the pitches the
voices sound, or `"any"` for a hand-played keyboard, and the velocity span) and
the instruments hand smplr `notesToLoad(range)`: only the regions covering those
pitches, in the velocity layers those velocities strike, are fetched and
decoded.

## Which instruments actually benefit

- **Piano** (`SplendidGrandPiano`) — fully. It hands the loader a preset and
  nothing else, so every sample goes through the shared cache.
- **Soundfont** — from `notesToLoad` only. It fetches its `<patch>-mp3.js` file
  and base64-decodes the notes itself, then passes the finished buffers to
  smplr, so they never enter the cache: a second track on the same patch
  decodes its own notes again (each only the notes it plays), and the buffers
  are freed with their instrument.

<!-- AUTOGENERATED:BEGIN — do not edit; regenerated by `./equin build` -->

## Plugin reference

- Description: Sonata audio sample loader: the SampleLoader every smplr instrument built against an AudioContext is given, over one refcounted cache of decoded samples per context and source — shared per sample by every instrument holding it, so N copies of an instrument cost one download and one decode, and dropped once no live instrument holds it (each holds through a lifetime signal aborted on dispose), so a tab keeps only what its current tracks play. notesToLoad: a voice range as smplr's notesToLoad.
- Cross-plugin:
  - Imported by:
    - `apps/sonata/audio/piano`
    - `apps/sonata/audio/soundfont`
- Web:
  - Exports (types): `SampleSource`
  - Exports (values):
    - `notesToLoad`
    - `sharedSampleLoader`

<!-- AUTOGENERATED:END -->
