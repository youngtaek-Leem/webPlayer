#!/usr/bin/env node
/**
 * Generates the small media tree used by the Playwright E2E tests under
 * e2e/fixtures (gitignored). Requires ffmpeg on PATH.
 *
 *   npm run fixtures            # create missing fixtures
 *   npm run fixtures -- --force # regenerate everything
 *
 * WAV is used for every audio fixture because Playwright's bundled Chromium
 * and WebKit lack some proprietary codecs. The MP4 clip is H.264/AAC so it
 * plays where those codecs exist (WebKit on macOS); video tests that need
 * decoding skip themselves when the clip cannot be loaded.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const fixtures = join(root, 'e2e', 'fixtures');
const force = process.argv.includes('--force');

function ensureFfmpeg() {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
  } catch {
    console.error('ffmpeg is required on PATH to generate E2E fixtures.');
    process.exit(1);
  }
}

function runFfmpeg(args) {
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'inherit' });
}

function wav(relativePath, { seconds, frequency, artist }) {
  const output = join(fixtures, relativePath);
  if (!force && existsSync(output)) return;
  mkdirSync(dirname(output), { recursive: true });
  const args = [
    '-f', 'lavfi', '-i', `sine=frequency=${frequency}:duration=${seconds}:sample_rate=44100`,
    '-ac', '1', '-c:a', 'pcm_s16le',
  ];
  // Deliberately no title tag: the file name (without extension) becomes the title,
  // while the artist tag still exercises metadata parsing.
  if (artist) args.push('-metadata', `artist=${artist}`);
  args.push(output);
  runFfmpeg(args);
  console.log(`created ${relativePath}`);
}

function mp4(relativePath, { seconds = 3, title = 'Test Clip' } = {}) {
  const output = join(fixtures, relativePath);
  if (!force && existsSync(output)) return;
  mkdirSync(dirname(output), { recursive: true });
  runFfmpeg([
    '-f', 'lavfi', '-i', `testsrc=size=320x180:rate=24:duration=${seconds}`,
    '-f', 'lavfi', '-i', `sine=frequency=330:duration=${seconds}:sample_rate=44100`,
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-profile:v', 'baseline', '-level', '3.0',
    '-c:a', 'aac', '-b:a', '64k', '-shortest', '-movflags', '+faststart',
    '-metadata', `title=${title}`,
    output,
  ]);
  console.log(`created ${relativePath}`);
}

ensureFfmpeg();
if (force && existsSync(fixtures)) {
  rmSync(fixtures, { recursive: true, force: true });
}
mkdirSync(fixtures, { recursive: true });

// Main folder: mixed durations/names so sorting, nested paths and seeking can be asserted.
// Durations are deliberately long enough (6-10 s) that end-of-track auto-advance
// cannot race the assertions while a track plays.
wav('Music/01 - Sine A.wav', { seconds: 8, frequency: 440, artist: 'Test Artist' });
wav('Music/02 - Sine B.wav', { seconds: 8, frequency: 660, artist: 'Test Artist' });
wav('Music/03 - Longer Track.wav', { seconds: 10, frequency: 330, artist: 'Second Artist' });
wav('Music/Sub/04 - Nested.wav', { seconds: 6, frequency: 880 });
mp4('Music/05 - Test Clip.mp4', { seconds: 12, title: 'Test Clip' });
writeFileSync(join(fixtures, 'Music', 'cover.jpg'), Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
writeFileSync(join(fixtures, 'Music', 'notes.txt'), 'not a media file\n');

// A second folder for switching folders / recent folders.
wav('Other/06 - Other Folder.wav', { seconds: 8, frequency: 550 });

// A folder with no supported media.
mkdirSync(join(fixtures, 'EmptyFolder'), { recursive: true });
writeFileSync(join(fixtures, 'EmptyFolder', 'readme.txt'), 'no media here\n');

console.log(`fixtures ready in ${fixtures}`);
