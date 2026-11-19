#!/usr/bin/env node
// Makes the morning briefing video from the morning board.
// 1. Takes the spoken segments from /api/briefing-script (every figure checked against the duty log).
// 2. Voices each segment (Kokoro if installed next to the project, else the Windows voice).
// 3. Lays the segments on a timeline by their real length, plays /?video=1 frame by frame, and joins it all with ffmpeg.
// Runs on the owner's machine (browser, voice and ffmpeg are local tools, not Gatehouse dependencies).
// Usage: node qwenwork/briefing/make-video.mjs http://127.0.0.1:8081 [--out file.mp4] [--work dir]
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync, spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const base = (process.argv[2]?.startsWith('http') ? process.argv[2] : 'http://127.0.0.1:8081').replace(/\/$/, '');
const company = arg('company', 'lumen');
const work = path.resolve(arg('work', path.join(root, '../tmp/briefing/board')));
const media = path.join(root, 'var/media');
const out = path.resolve(arg('out', path.join(media, 'briefing.mp4')));
fs.mkdirSync(work, { recursive: true }); fs.mkdirSync(media, { recursive: true });
const FPS = 30, LEAD = .4, GAP = .6, TAIL = 1.5, MAX = 60;

const run = (exe, args) => {
  const r = spawnSync(exe, args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`${exe} failed: ${r.error || r.stderr}`);
  return r.stdout;
};
const seconds = (wav) => Number(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', wav]).trim());

// --- 1. the words
const q = company === 'lcims' ? '?company=lcims' : '';
const script = await (await fetch(`${base}/api/briefing-script${q}`)).json();
const bad = script.checks?.findIndex(c => c && c.length);
if (bad >= 0) throw new Error(`Segment ${bad} has figures not in the duty log: ${script.checks[bad].join(', ')}`);

// --- 2. the voice
const kokoro = path.resolve(arg('model', path.join(root, '../tmp/kokoro')));
const python = path.join(kokoro, 'venv/Scripts/python.exe');
const useKokoro = fs.existsSync(python) && fs.existsSync(path.join(kokoro, 'kokoro-v1.0.onnx'));
const spoken = (text) => text.replace(/S\$\s?/g, '').replace(/(\d)%/g, '$1 percent');
const voice = (text, wav) => {
  if (useKokoro) {
    const code = `import sys, soundfile as sf\nfrom kokoro_onnx import Kokoro\nk=Kokoro(${JSON.stringify(path.join(kokoro, 'kokoro-v1.0.onnx'))},${JSON.stringify(path.join(kokoro, 'voices-v1.0.bin'))})\na,sr=k.create(sys.argv[1],voice='bf_emma',speed=1.1,lang='en-gb')\nsf.write(sys.argv[2],a,sr)`;
    run(python, ['-c', code, text, wav]);
  } else {
    const ps = `Add-Type -AssemblyName System.Speech; $s=New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.SetOutputToWaveFile('${wav}'); $s.Speak([Console]::In.ReadToEnd()); $s.Dispose()`;
    const r = spawnSync('powershell', ['-NoProfile', '-Command', ps], { input: text, encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`Windows voice failed: ${r.stderr}`);
  }
};
let segs = script.segments.map((s, i) => { const wav = path.join(work, `seg-${i}.wav`); voice(spoken(s.text), wav); return { ...s, wav, len: seconds(wav) }; });
const total = (list) => LEAD + list.reduce((a, s) => a + s.len + GAP, 0) - GAP + TAIL;
if (total(segs) > MAX) segs = segs.filter(s => s.kind !== 'due');
while (total(segs) > MAX && segs.filter(s => s.kind === 'stop').length > 1) segs.splice(segs.findLastIndex(s => s.kind === 'stop'), 1);
let t = LEAD;
const timeline = segs.map(s => { const r = { start: t, end: t + s.len }; t += s.len + GAP; return r; });
const duration = Math.min(MAX, timeline.at(-1).end + TAIL);

// --- 3. the pictures
const { chromium } = await import(arg('playwright', pathToFileURL(path.join(root, '../tmp/tools/node_modules/playwright-core/index.mjs')).href));
const browser = await chromium.launch({ executablePath: arg('chrome', path.join(os.homedir(), 'AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe')) });
const page = await browser.newPage({ viewport: { width: 390, height: 693 }, deviceScaleFactor: 1080 / 390 });
await page.goto(`${base}/?video=1${company === 'lcims' ? '&company=lcims' : ''}`, { waitUntil: 'networkidle' });
const kinds = await page.evaluate(async () => { await window.gatehouseReplay.ready; return window.gatehouseReplay.segments.map(s => s.kind + (s.event || '')); });
// the page holds every segment; give the dropped ones an empty slot after the end
const keep = segs.map(s => s.kind + (s.event || ''));
const full = kinds.map(k => { const i = keep.indexOf(k); return i >= 0 ? timeline[i] : { start: duration + 10, end: duration + 11 }; });
await page.evaluate(tl => window.gatehouseReplay.setTimeline(tl), full);

const audio = path.join(work, 'voice.wav');
const inputs = segs.flatMap(s => ['-i', s.wav]);
const mix = segs.map((s, i) => `[${i}:a]adelay=${Math.round(timeline[i].start * 1000)}|${Math.round(timeline[i].start * 1000)}[a${i}]`).join(';') + ';' + segs.map((_, i) => `[a${i}]`).join('') + `amix=inputs=${segs.length}:normalize=0[a]`;
run('ffmpeg', ['-v', 'error', '-y', ...inputs, '-filter_complex', mix, '-map', '[a]', '-t', String(duration), audio]);
const encoder = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-vcodec', 'png', '-i', 'pipe:0', '-i', audio, '-map', '0:v', '-map', '1:a', '-vf', 'scale=1080:1920,setsar=1,format=yuv420p', '-c:v', 'libx264', '-preset', 'fast', '-crf', '20', '-c:a', 'aac', '-b:a', '160k', '-t', String(duration), '-movflags', '+faststart', out], { stdio: ['pipe', 'ignore', 'inherit'] });
const done = new Promise((resolve, reject) => { encoder.on('error', reject); encoder.on('close', c => (c === 0 ? resolve() : reject(new Error(`ffmpeg exit ${c}`)))); });
const frames = Math.round(duration * FPS);
for (let i = 0; i < frames; i++) {
  await page.evaluate(x => window.gatehouseReplay.seek(x), i / FPS);
  const png = await page.screenshot({ type: 'png' });
  if (!encoder.stdin.write(png)) await new Promise(r => encoder.stdin.once('drain', r));
  if (i === frames - 1) fs.writeFileSync(path.join(path.dirname(out), 'briefing.png'), png);
}
encoder.stdin.end();
await done;
await browser.close();
fs.writeFileSync(path.join(work, 'timeline.json'), JSON.stringify({ voice: useKokoro ? 'Kokoro' : 'Windows', duration, segments: segs.map((s, i) => ({ kind: s.kind, text: s.text, ...timeline[i] })) }, null, 2));
console.log(JSON.stringify({ out, duration, segments: segs.length, voice: useKokoro ? 'Kokoro' : 'Windows' }));
