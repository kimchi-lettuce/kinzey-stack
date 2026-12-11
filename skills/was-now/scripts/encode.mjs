// Re-encodes a raw recording for the page: constant 30fps, h264, scaled, optionally trimmed and blurred.
// Constant frame rate is not cosmetic. A recorder that writes a frame only when the screen changes leaves a variable-rate
// copy that can drop the last frame of a fade and hold a half-faded one for a second, which reads as a bug that isn't there.
import { execFileSync } from 'node:child_process';
import { renameSync } from 'node:fs';

/** `blur` boxes are fractions of the frame (0–1): an email, a name or any private data on a production build. */
function blurFilters(blur = []) {
  const filters = [];
  let last = '[0:v]';
  blur.forEach((box, index) => {
    const area = `w=iw*${box.width}:h=ih*${box.height}:x=iw*${box.x}:y=ih*${box.y}`;
    filters.push(`${last}split[base${index}][copy${index}]`);
    filters.push(`[copy${index}]crop=${area},boxblur=20:2[blurred${index}]`);
    filters.push(`[base${index}][blurred${index}]overlay=x=W*${box.x}:y=H*${box.y}[out${index}]`);
    last = `[out${index}]`;
  });
  return { filters, last };
}

/**
 * @param {{ trimStart?: number, duration?: number, width?: number, blur?: { x: number, y: number, width: number, height: number }[] }} options
 *   `duration` cuts the clip after that many seconds from `trimStart`, so nothing after the run is kept.
 */
export function encodeVideo(input, output, { trimStart = 0, duration, width = 400, blur = [] } = {}) {
  const { filters, last } = blurFilters(blur);
  filters.push(`${last}fps=30,scale=${width}:-2:flags=lanczos,format=yuv420p[final]`);

  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-y',
    ...(trimStart > 0 ? ['-ss', trimStart.toFixed(2)] : []),
    '-i',
    input,
    ...(duration > 0 ? ['-t', duration.toFixed(2)] : []),
    '-filter_complex',
    filters.join(';'),
    '-map',
    '[final]',
    '-an',
    '-c:v',
    'libx264',
    '-crf',
    '26',
    '-preset',
    'slow',
    '-movflags',
    '+faststart',
    output,
  ]);
}

/** Blurs a still in place, with the same boxes a video of the scenario would get. */
export function blurStill(file, blur = []) {
  if (!blur.length) return;
  const { filters, last } = blurFilters(blur);
  const temporary = `${file}.blurring.png`;
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', file, '-filter_complex', filters.join(';'), '-map', last, '-frames:v', '1', temporary]);
  renameSync(temporary, file);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [input, output, trim = '0', width = '400'] = process.argv.slice(2);
  if (!input || !output) throw new Error('Usage: node encode.mjs <input> <output.mp4> [trimStartSeconds] [width]');
  encodeVideo(input, output, { trimStart: Number(trim), width: Number(width) });
}
