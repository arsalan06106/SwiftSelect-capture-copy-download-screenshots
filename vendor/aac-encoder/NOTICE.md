# @mediabunny/aac-encoder

`aacEncoder.js`, and parts of `videoEngine.js`, `soundEngine.js` and `mediaParts.js`, are
[@mediabunny/aac-encoder](https://github.com/Vanilagy/mediabunny/tree/main/packages/aac-encoder) 1.66.8, under the
Mozilla Public License 2.0 (see `LICENSE`). `aacEncoder.js` is its worker, unchanged. In it is the AAC encoder of
[FFmpeg](https://ffmpeg.org) (libavcodec, libavutil), as WebAssembly, under the GNU LGPL 2.1 or later (see
`COPYING.LGPLv2.1`). It makes the sound of a clip AAC, which every phone plays.
Its source: https://www.npmjs.com/package/@mediabunny/aac-encoder/v/1.66.8, that of FFmpeg (unmodified):
https://github.com/FFmpeg/FFmpeg/commit/60a2818f76dcd1fee3155b1791304af104a0fc1b
To use a changed one: put its worker in the place of `aacEncoder.js`.
