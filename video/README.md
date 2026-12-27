# Canvy videos

- **Promo, 30 seconds** ([promo/](promo/)): "30 seconds before the presentation". See [below](#promo-30-seconds).
- **Intro, 75 seconds**: the rest of this page.

## Promo, 30 seconds

1920×1080 at 60 fps, and 1080×1920 for TikTok and Reels. Thai voice-over, music at 120 beats a minute with every cut on a beat. The countdown on screen is the real running time.
The drawings are taken from the editor itself, and the music and effects are generated in code, so there is nothing to license.

```sh
node video/tts.mjs --script promo/script.th.json   # voice, about $0.02
python3 video/promo/extract.py                     # drawings from the editor
python3 video/promo/render.py                      # picture (--stills 1,8,25 for a quick look)
python3 video/promo/extract.py --tall              # the same for 9:16: the flow runs downwards
python3 video/promo/render.py --tall
python3 video/promo/sound.py                       # music, effects, mix -> out/canvy-promo-30s.mp4 and out/canvy-promo-30s-9x16.mp4
```

`sound.py` needs `numpy` and `scipy`. Times are in seconds in `script.th.json` (voice), `index.html` (picture) and `sound.py` (effects); move all three together.
In `index.html`, `P(wide, tall)` holds the value for each shape. In the tall film, keep words between 200 px from the top and 440 px from the bottom: the apps put their own buttons and captions there.

# Canvy intro video (Thai voice-over)

A motion-graphic introduction to Canvy, about 65–80 seconds at 1920×1080, with a Thai voice-over and Thai subtitles.
Each scene is animated in code in Canvy's hand-drawn look ([motion/index.html](motion/index.html)). The voice is
ElevenLabs **Eleven v4** with voice `7XW5JhaNn90bnFojQ5DA`, called through OpenRouter.

| File | What it does |
| --- | --- |
| `script.th.json` | Voice model and voice, plus each scene's spoken line (`say`, spelled the way it should sound) and subtitle (`sub`) |
| `tts.mjs` | Makes one mp3 per scene through OpenRouter. Clips are cached by their text, so only changed lines cost money |
| `motion/index.html` | The animation. Open it in a browser to preview it (space pauses, ←/→ seeks, `?t=20` starts at 20 s) |
| `render.py` | Renders the animation frame by frame into `out/motion.mp4`. Scene lengths follow the voice clips |
| `build.mjs` | Adds the voice (and `music.mp3`, if you put one here) and writes `out/canvy-intro-th.mp4` and `.srt` |

## Make the video

1. Put your OpenRouter key in `video/.env.local` (this file is git-ignored):

   ```
   OPENROUTER_API_KEY=sk-or-...
   ```

2. Try the voice on one line first:

   ```sh
   node video/tts.mjs --test "สวัสดีครับ นี่คือแคนวี่ เครื่องมือวาดไดอะแกรม"
   ```

3. Make every line, render, and put the video together:

   ```sh
   node video/tts.mjs
   python3 video/render.py
   node video/build.mjs
   ```

The result is `video/out/canvy-intro-th.mp4`. The whole voice-over is about 650 characters, roughly $0.05 at $0.08 per 1,000 characters.

Without a key, `render.py` and `build.mjs` still make a silent draft, with scene lengths estimated from the text.

## Changing it

- **Wording:** edit `say` and `sub` in `script.th.json`, run `node video/tts.mjs` (it redoes only the changed lines), then render and build again.
- **Voice:** set `tts.voice` (a voice ID, or one of OpenRouter's names such as `sarah` or `lily`). `--voices` lists the names. `tts.model` can be `elevenlabs/eleven-v3`.
- **Pronunciation:** write English words the way they should sound in `say`, for example แคนวี่ for Canvy and คลอด for Claude.
- **Animation:** each scene is a function in `motion/index.html` that draws frame `t` of a scene `D` seconds long.
- **No subtitles in the picture:** `python3 video/render.py --no-captions`; the `.srt` is still written.
