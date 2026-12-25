# bandage: notes for agents

Music as text for Blood: reads it, checks it, renders it and listens to the result. [README.md](README.md) for users, [SPEC.md](SPEC.md) binds, [NOTES.md](NOTES.md) has the reasons.
`blood check`, `blood test . --release --timeout=300`.

- **This repository is public,** and so is `docs/` the moment it reaches `main` (GitHub Pages). Only music in the public domain, with its source named.
- The root is a library without files or devices; the command line lives in `cli/`, the browser build in `wasm/`.
- The site has the same WebAssembly as the commit: after a change of the library run `web/`'s build, `./release.sh dry X.Y.Z` compares them.
- The site explains from the beginning, in small steps: letters, lengths, two players, a waltz. No term before it is needed.
- `listen` measures, it has no ears. Let somebody hear a new mix before it is published.
- Known names of instruments are in `voices.blood`; "piano" is not among the built-in five.
- A server for a look at the site under WSL: `python3 -m http.server 8080 --bind 127.0.0.1 --directory docs`, and open `127.0.0.1`, not `localhost`.

Releases: `./release.sh dry X.Y.Z`, then `publish`. Patches go out once the checks are green, a new minor version needs the maintainer's word. What users notice goes into CHANGELOG.md.
