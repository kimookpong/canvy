#!/usr/bin/env node
// Adds the Thai voice-over to the rendered motion video and writes the subtitles.
//   node video/build.mjs   → video/out/canvy-intro-th.mp4 and canvy-intro-th.srt
// Needs video/out/motion.mp4 + timeline.json (render.py). Each scene's line (video/out/audio/<id>.mp3, from tts.mjs)
// starts `lead` seconds into its scene. Scenes without audio stay silent, so a draft works before the key is set.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = dirname(fileURLToPath(import.meta.url)), OUT = join(DIR, 'out');
const video = join(OUT, 'motion.mp4'), tlFile = join(OUT, 'timeline.json');
if (!existsSync(video) || !existsSync(tlFile)) { console.error('Render first: python3 video/render.py'); process.exit(1); }
const tl = JSON.parse(readFileSync(tlFile, 'utf8')), music = join(DIR, 'music.mp3');

const inputs = ['-i', video], parts = [], srt = []; let t = 0, voiced = 0;
const ts = x => { const ms = Math.round(x * 1000); return [Math.floor(ms / 3600000), Math.floor(ms / 60000) % 60, Math.floor(ms / 1000) % 60].map(v => String(v).padStart(2, '0')).join(':') + ',' + String(ms % 1000).padStart(3, '0'); };
const script = JSON.parse(readFileSync(join(DIR, 'script.th.json'), 'utf8'));
for (const [i, s] of tl.scenes.entries()) {
  const a = join(OUT, 'audio', s.id + '.mp3');
  if (existsSync(a)) { inputs.push('-i', a); const n = inputs.filter(x => x === '-i').length - 1, d = Math.round((t + tl.lead) * 1000); parts.push(`[${n}:a]adelay=${d}|${d},aformat=sample_rates=48000:channel_layouts=stereo[a${n}]`); voiced++; }
  srt.push(`${i + 1}\n${ts(t + tl.lead)} --> ${ts(t + s.len - .15)}\n${s.sub}\n`);
  t += s.len;
}
let filter, map;
const voices = parts.map(p => p.match(/\[a\d+\]$/)[0]).join('');
if (existsSync(music)) { // optional background music under the voice, ducked to about 12%
  inputs.push('-stream_loop', '-1', '-i', music); const m = inputs.filter(x => x === '-i').length - 1;
  parts.push(`[${m}:a]volume=0.12,atrim=duration=${t},afade=t=out:st=${Math.max(0, t - 2)}:d=2,aformat=sample_rates=48000:channel_layouts=stereo[bg]`);
  filter = parts.join(';') + `;${voices}[bg]amix=inputs=${voiced + 1}:normalize=0:duration=longest,atrim=duration=${t}[mix]`;
} else filter = voiced ? parts.join(';') + `;${voices}amix=inputs=${voiced}:normalize=0:duration=longest,apad,atrim=duration=${t}[mix]` : `anullsrc=r=48000:cl=stereo,atrim=duration=${t}[mix]`;
map = ['-map', '0:v', '-map', '[mix]'];
const mp4 = join(OUT, 'canvy-intro-th.mp4');
execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...inputs, '-filter_complex', filter, ...map, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', mp4], { stdio: 'inherit' });
writeFileSync(join(OUT, 'canvy-intro-th.srt'), srt.join('\n'));
console.log(`${mp4}  ${t.toFixed(1)} s, voice on ${voiced}/${tl.scenes.length} scenes${existsSync(music) ? ', with music' : ''}`);
