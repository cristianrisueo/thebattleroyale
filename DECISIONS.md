# Decisions

One line per non-obvious decision: what, and why.

- Static export (`output: "export"`): guarantees no API routes; the browser calls Anthropic directly. Cache Components / Partial Prefetching removed because Next 16.5 does not support them with static export.
- Fonts: Oswald (display), IBM Plex Mono (data), Noto Serif JP (kanji accents) via `next/font`; JP font not preloaded (unicode-range slices) to keep first paint fast.
