// Paints the pictures on the made-up pages: landscapes marched through
// noise, stoneware traced with soft boxes, and one long dive from the stars
// to the sea floor. Every picture is a formula in paint/*.glsl; nothing is
// downloaded. node shoot/paint.mjs [name …]
import fs from 'node:fs';
import path from 'node:path';
import { FILM, OUT, CHROME, GPU, puppeteer } from './rig.mjs';
import { takeChip } from './chip.mjs';

const DIR = path.join(OUT, 'art');
const lib = fs.readFileSync(path.join(FILM, 'shoot/paint/lib.glsl'), 'utf8');
/** name: [file, width, height, samples, variant, quality] */
export const WORKS = {
  fjord: ['land', 2560, 1800, 20, 0], aurora: ['land', 2000, 1400, 16, 1], dunes: ['dunes', 2000, 1400, 16, 0], dusk: ['land', 2000, 1400, 16, 2],
  still: ['clay', 2560, 1600, 400, 0], vase: ['clay', 1280, 1500, 400, 1], bowl: ['clay', 1280, 1500, 400, 2], bottle: ['clay', 1280, 1500, 400, 3], cup: ['clay', 1280, 1500, 400, 4], lamp: ['clay', 1280, 1500, 400, 5], stool: ['clay', 1280, 1500, 400, 6],
  silk0: ['silk', 1600, 1600, 12, 0], silk1: ['silk', 1600, 1600, 12, 1], silk2: ['silk', 1600, 1600, 12, 2], silk3: ['silk', 1600, 1600, 12, 3],
  ...Object.fromEntries([...Array(10).keys()].map((i) => [`dive${i}`, ['dive', 2560, 2048, 8, i]])),
};
if (process.argv[1].endsWith('paint.mjs')) {
  const want = process.argv.slice(2), scale = +(process.env.SCALE || 1), spp = +(process.env.SPP || 1);
  fs.mkdirSync(DIR, { recursive: true });
  const release = await takeChip('painting');
  const b = await puppeteer.launch({ executablePath: CHROME, headless: true, pipe: true, protocolTimeout: 3600000, args: GPU });
  const p = await b.newPage(); p.on('console', (m) => /GPU stall|INVALID_OP/.test(m.text()) || console.log(m.text().slice(0, 1500)));
  for (const [name, [file, W, H, samples, variant]] of Object.entries(WORKS)) {
    if (want.length ? !want.some((w) => name.startsWith(w)) : fs.existsSync(path.join(DIR, name + '.jpg'))) continue;
    const t0 = Date.now(), src = fs.readFileSync(path.join(FILM, 'shoot/paint', file + '.glsl'), 'utf8');
    const data = await p.evaluate(async (src, w, h, samples, variant, tile) => {
      const c = new OffscreenCanvas(w, h), g = c.getContext('webgl2', { preserveDrawingBuffer: true });
      g.getExtension('EXT_color_buffer_float'); g.getExtension('EXT_float_blend');
      const sh = (t, s) => { const x = g.createShader(t); g.shaderSource(x, s); g.compileShader(x); if (!g.getShaderParameter(x, g.COMPILE_STATUS)) console.log(g.getShaderInfoLog(x)); return x; };
      const prog = (fs) => { const pr = g.createProgram(); g.attachShader(pr, sh(g.VERTEX_SHADER, `#version 300 es\nvoid main(){gl_Position=vec4(vec2(gl_VertexID%2,gl_VertexID/2)*4.-1.,0,1);}`)); g.attachShader(pr, sh(g.FRAGMENT_SHADER, fs)); g.linkProgram(pr); return pr; };
      const paint = prog(src), show = prog(`#version 300 es\nprecision highp float;uniform sampler2D a;uniform float n;out vec4 o;void main(){vec3 c=texelFetch(a,ivec2(gl_FragCoord.xy),0).rgb/n;c=mix(c*12.92,1.055*pow(max(c,0.),vec3(1./2.4))-.055,step(.0031308,c));o=vec4(c+(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5)-.5)/255.,1);}`);
      const tx = g.createTexture(); g.bindTexture(g.TEXTURE_2D, tx); g.texStorage2D(g.TEXTURE_2D, 1, g.RGBA32F, w, h); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.NEAREST); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.NEAREST);
      const fb = g.createFramebuffer(); g.bindFramebuffer(g.FRAMEBUFFER, fb); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, tx, 0);
      g.viewport(0, 0, w, h); g.enable(g.SCISSOR_TEST); g.useProgram(paint); g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE);
      const U = (n) => g.getUniformLocation(paint, n), px = new Float32Array(4);
      g.uniform2f(U('R'), w, h); g.uniform1i(U('variant'), variant);
      // The chip also draws the desktop. Every tile is waited for before the
      // next is sent, kept to a few hundredths of a second, and followed by a
      // breath: a queue of heavy draws can hang the whole computer.
      let side = 48, slow = 0; const nap = () => new Promise((r) => setTimeout(r, 3));
      for (let s = 0; s < samples; s++) {
        g.uniform1i(U('S'), s);
        for (let y = 0; y < h; ) {
          let row = side;
          for (let x = 0; x < w; x += row) {
            const t = performance.now();
            g.scissor(x, y, row, row); g.drawArrays(g.TRIANGLES, 0, 3); g.readPixels(x, y, 1, 1, g.RGBA, g.FLOAT, px);
            slow = Math.max(slow * 0.97, performance.now() - t);
            await nap();
          }
          y += row;
          side = Math.max(32, Math.min(tile, Math.round(row * Math.min(1.5, Math.max(0.5, Math.sqrt(25 / Math.max(1, slow)))))));
        }
      }
      g.disable(g.SCISSOR_TEST); g.disable(g.BLEND); g.bindFramebuffer(g.FRAMEBUFFER, null); g.useProgram(show); g.uniform1f(g.getUniformLocation(show, 'n'), samples); g.drawArrays(g.TRIANGLES, 0, 3);
      const bytes = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.95 })).arrayBuffer());
      g.getExtension('WEBGL_lose_context')?.loseContext();
      let out = ''; for (let i = 0; i < bytes.length; i += 8192) out += String.fromCharCode(...bytes.subarray(i, i + 8192)); return btoa(out);
    }, lib + src, Math.round(W * scale), Math.round(H * scale), Math.max(1, Math.round(samples * spp)), variant, 640);
    fs.writeFileSync(path.join(DIR, name + '.jpg'), Buffer.from(data, 'base64'));
    console.log('painted', name, ((Date.now() - t0) / 1000).toFixed(1) + ' s');
  }
  await b.close(); release();
}
