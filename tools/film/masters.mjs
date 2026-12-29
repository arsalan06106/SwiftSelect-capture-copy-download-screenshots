// From the cut to the files that are handed over:  node masters.mjs     (only thumbnail, captions and text:  node masters.mjs text)
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { spawnSync } from 'node:child_process'; import { END, CHAPTERS } from './timeline.mjs';
const HERE = fileURLToPath(new URL('.', import.meta.url)), OUT = HERE + 'out/', TO = path.join(HERE, '../../Chrome Web Store assets/v4/video/'), SRC = OUT + 'film-1080.mp4', LIMIT = 290e6; process.chdir(HERE); fs.mkdirSync(TO, { recursive: true });
const run = (cmd, a) => { const r = spawnSync(cmd, a, { stdio: 'inherit', cwd: OUT }); if (r.status) process.exit(1); }, mb = (f) => (fs.statSync(f).size / 1e6).toFixed(1) + ' MB', tags = ['-pix_fmt', 'yuv420p', '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'];
// two passes: the size is given, and the first pass finds where the bits are needed
const rate = Math.floor(((LIMIT * 8 * 0.985) / (END / 60) - 320000) / 1000), file = TO + 'SwiftSelect-4.0-film-1080p60.mp4', x = ['-c:v', 'libx264', '-profile:v', 'high', '-level', '4.2', '-preset', 'slower', '-b:v', rate + 'k', '-maxrate', '45000k', '-bufsize', '60000k', '-g', '240', '-x264-params', 'aq-mode=3:aq-strength=0.9:psy-rd=0.8,0.05', ...tags];
if (process.argv[2] !== 'text') { run('ffmpeg', ['-y', '-v', 'error', '-i', SRC, ...x, '-pass', '1', '-an', '-f', 'null', '-']); run('ffmpeg', ['-y', '-v', 'error', '-i', SRC, ...x, '-pass', '2', '-c:a', 'copy', '-movflags', '+faststart', file]); console.log('1080p60', mb(file), 'at', rate, 'kbit/s'); for (const f of fs.readdirSync(OUT)) if (f.startsWith('ffmpeg2pass')) fs.rmSync(OUT + f); }
// the picture for YouTube, drawn twice as large and brought down
run('node', [HERE + 'stage/cover.mjs', OUT + 'cover.png']); run('ffmpeg', ['-y', '-v', 'error', '-i', OUT + 'cover.png', '-vf', 'scale=1280:720:flags=area', '-frames:v', '1', '-q:v', '1', '-pix_fmt', 'yuvj420p', TO + 'thumbnail.jpg']);
run('node', [HERE + 'captions.mjs', 'srt', TO + 'SwiftSelect-4.0-film.srt'].map(String));
// the page on YouTube: the chapter times come from the same clock as the film (no chapter shorter than ten seconds)
const at = (id) => { const s = Math.floor(CHAPTERS.find((c) => c.id === id).from / 60); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
fs.writeFileSync(TO + 'YOUTUBE.md', `# The film on YouTube

**Title**

\`\`\`
SwiftSelect 4: screenshots, screen recording and a clipboard for Chrome (free extension)
\`\`\`

**Description**

\`\`\`
SwiftSelect is a free extension for Chrome that takes screenshots, records your screen and keeps what you copy. Drag over anything on a page and let go: it is copied, and it can be saved at the same moment.

This film shows each feature from the button you click to the result. SwiftSelect captures an area, several areas as one picture, a whole page, a chat that scrolls inside its own window, or a page wider than your screen. It copies words, even where a page does not let you select them, and a table stays a table. It keeps what you copied close, on every page. It has a studio for marks, looks, cropping and layers, and it covers private details before you share. It records a tab or an area with sound, voice and clicks, and turns the good part into a GIF. And it keeps every capture in one place, where you find it again by any word.

No account. No uploads. Everything stays on your computer.

Get it free on the Chrome Web Store: https://chromewebstore.google.com/detail/swiftselect-capture-copy/aboceojignbeaclebdpjjgkocmdldoec
Code and help on GitHub: https://github.com/arsalan06106/SwiftSelect-capture-copy-download-screenshots

Filmed in the real extension, version 4.0.0, on made-up pages with made-up names and pictures.

${[['hold', 'What SwiftSelect is and does'], ['letgo', 'Capture an area'], ['precise', 'Snap and shapes'], ['several', 'Several areas in one picture'], ['page', 'Full page'], ['edge', 'A whole chat, and the full width'], ['words', 'Copy text'], ['clip', 'The clipboard'], ['yours', 'Hide private details'], ['studio', 'The Studio: mark, crop, looks, layers'], ['film', 'Record the tab'], ['kept', 'Gallery: search, compare, convert'], ['all', 'Light and dark'], ['end', 'Where to get it']].map(([id, name]) => `${at(id)} ${name}`).join('\n')}

Shortcuts: Alt+X an area, Alt+S what you see, Alt+Shift+F the whole page, Alt+H the full width.
\`\`\`

**Tags**

\`\`\`
chrome extension, screenshot, full page screenshot, scrolling screenshot, annotate screenshot, screen recorder, clipboard manager, screen capture
\`\`\`

Upload as Public or Unlisted, not made for kids, with ads off. Music and sounds were made for this film, there is nothing to license.

**Files**

- \`SwiftSelect-4.0-film-1080p60.mp4\`: the film, 1920 x 1080, 60 pictures a second
- \`thumbnail.jpg\`: 1280 x 720
- \`SwiftSelect-4.0-film.srt\`: English captions
`); console.log('YOUTUBE.md');
