# Site

Static files, no framework and no build step. Serve this folder with a server that answers range
requests (the video needs them to seek), for example:

```sh
npx http-server docs
```

`python3 -m http.server` shows the page too, but the hero's video cannot jump with it.

Files made from the package and from `songs/danse.alda`:

| File | How |
|---|---|
| `bandage.wasm` | `./web/build.sh`, then copy `web/bandage.wasm` here |
| `img/hero.webp` | `scene still --at 13.2 --size 1920x1080 --out hero.png`, WebP quality 82; `hero-960.webp` is half size, quality 80 |
| `media/box.webm`, `box.mp4` | `scene frames --from 0 --to 42 --fps 30 --size 1280x720` piped into ffmpeg; VP9 and H.264, two passes, 540 kbit/s |
| `media/good.mp3`, `hurt.mp3` | renders of `danse.mix.json` and `danse-hurt.mix.json` with GeneralUser GS, MP3 at 96 kbit/s |
| `data/danse.json` | `scene data --good good.wav --hurt hurt.wav --out danse.json` |
| `img/strip.svg` | one circle per note of `data/danse.json`, 60 units a second |
| `img/card.jpg` | the hero at 1200x630 |

`scene` is the program in [`../scene`](../scene): `./render.sh` builds it, and its video frames are
raw RGBA on standard output:

```sh
cd scene && ./render.sh
out/scene.exe frames --size 1280x720 --fps 30 |
    ffmpeg -f rawvideo -pix_fmt rgba -s 1280x720 -r 30 -i - -crf 12 master.mp4
```

The printouts of `listen` in `index.html` are typed in by hand: change them when the mixes or the
check change. OpenMono in `fonts/` is under the SIL Open Font License, see `fonts/OFL.txt`.
