#!/usr/bin/env node
// Thai voice-over for the Canvy intro video: ElevenLabs through OpenRouter (POST /api/v1/audio/speech).
//
//   node video/tts.mjs --test "สวัสดีครับ นี่คือแคนวี่" [--voice lily]   one sample → video/out/test-<voice>.mp3
//   node video/tts.mjs                                                  every scene → video/out/audio/<id>.mp3
//   node video/tts.mjs --only 03-types                                  one scene again
//   node video/tts.mjs --voices                                         list the voices this model accepts
//
// The key comes from OPENROUTER_API_KEY, or a line OPENROUTER_API_KEY=… in video/.env.local (git-ignored).
// Clips are cached by their text and settings, so re-running only pays for scenes whose wording changed.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2), opt = {};
for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : true;
// --script promo/script.th.json: another film's lines; its audio goes to promo/out/
const SCRIPT = join(DIR, typeof opt.script === 'string' ? opt.script : 'script.th.json'), OUT = join(dirname(SCRIPT), 'out'), AUDIO = join(OUT, 'audio');
const script = JSON.parse(readFileSync(SCRIPT, 'utf8'));

function apiKey() {
  let k = process.env.OPENROUTER_API_KEY || '';
  const f = join(DIR, '.env.local');
  if (!k && existsSync(f)) { const m = readFileSync(f, 'utf8').match(/^\s*OPENROUTER_API_KEY\s*=\s*["']?([^"'\s]+)/m); if (m) k = m[1]; }
  if (!k) { console.error('No OpenRouter key. Put OPENROUTER_API_KEY=… in video/.env.local, or export it in this terminal.'); process.exit(2); }
  return k;
}
const tts = { ...script.tts, ...(typeof opt.voice === 'string' ? { voice: opt.voice } : {}), ...(typeof opt.model === 'string' ? { model: opt.model } : {}) };

async function speak(text, file) {
  const body = { model: tts.model, input: text, voice: tts.voice, response_format: 'mp3', speed: tts.speed };
  const el = {}; if (tts.language_code) el.language_code = tts.language_code; if (tts.voice_settings) el.voice_settings = tts.voice_settings;
  if (Object.keys(el).length) body.provider = { options: { elevenlabs: el } };
  for (let attempt = 1; attempt <= 3; attempt++) {
    const r = await fetch('https://openrouter.ai/api/v1/audio/speech', { method: 'POST', headers: { Authorization: 'Bearer ' + apiKey(), 'Content-Type': 'application/json', 'X-Title': 'Canvy intro video' }, body: JSON.stringify(body) });
    if (r.ok) { writeFileSync(file, Buffer.from(await r.arrayBuffer())); return; }
    const err = await r.json().catch(() => ({})), msg = err.error?.message || r.statusText;
    if ((r.status === 502 || r.status === 429) && attempt < 3) { console.error(`  ${r.status} ${msg} — retrying`); await new Promise(res => setTimeout(res, 2000 * attempt)); continue; }
    console.error(`OpenRouter answered ${r.status}: ${msg}`); process.exit(1);
  }
}
const seconds = f => +execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).toString().trim();

mkdirSync(AUDIO, { recursive: true });
if (opt.voices) {
  const r = await fetch('https://openrouter.ai/api/v1/audio/speech/models/' + tts.model); const j = await r.json().catch(() => ({}));
  console.log(JSON.stringify(j, null, 2).match(/"values":\s*\[[^\]]*\]/)?.[0] || JSON.stringify(j, null, 2)); process.exit(0);
}
if (opt.test) {
  const text = typeof opt.test === 'string' ? opt.test : script.scenes[0].say, file = join(OUT, `test-${tts.voice}.mp3`);
  await speak(text, file); console.log(`${file}  (${seconds(file).toFixed(1)} s, voice ${tts.voice}, model ${tts.model})`); process.exit(0);
}
const durations = existsSync(join(OUT, 'durations.json')) ? JSON.parse(readFileSync(join(OUT, 'durations.json'), 'utf8')) : {};
let chars = 0;
for (const s of script.scenes) {
  if (typeof opt.only === 'string' && s.id !== opt.only) continue;
  const hash = createHash('sha256').update(JSON.stringify([s.say, tts])).digest('hex').slice(0, 12), file = join(AUDIO, s.id + '.mp3'), stamp = file + '.hash';
  if (existsSync(file) && existsSync(stamp) && readFileSync(stamp, 'utf8') === hash) { durations[s.id] = seconds(file); console.log(`${s.id}  cached  ${durations[s.id].toFixed(1)} s`); continue; }
  await speak(s.say, file); writeFileSync(stamp, hash); chars += s.say.length;
  durations[s.id] = seconds(file); console.log(`${s.id}  ${durations[s.id].toFixed(1)} s`);
}
writeFileSync(join(OUT, 'durations.json'), JSON.stringify(durations, null, 1));
console.log(`\n${chars} characters sent (about $${(chars * 0.00008).toFixed(3)}). Total voice ${Object.values(durations).reduce((a, b) => a + b, 0).toFixed(1)} s. Next: python3 video/render.py && node video/build.mjs`);
