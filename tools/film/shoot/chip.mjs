// One heavy job on the graphics chip at a time: it draws the desktop too.
// A folder is the lock, so that other tools can hold it as well.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const LOCK = process.env.CHIP_LOCK || path.join(os.tmpdir(), 'swiftselect-gpu.lock');
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

export async function takeChip(what) {
  for (let told = false; ; ) {
    try { fs.mkdirSync(LOCK); break; } catch {}
    let pid = 0; try { pid = +fs.readFileSync(path.join(LOCK, 'pid'), 'utf8').split(' ')[0]; } catch {}
    const age = Date.now() - (fs.statSync(LOCK, { throwIfNoEntry: false })?.mtimeMs ?? Date.now());
    if ((pid && !alive(pid)) || (!pid && age > 30 * 60000)) { fs.rmSync(LOCK, { recursive: true, force: true }); continue; }
    if (!told) { console.log('waiting for the graphics chip, held by', pid || 'another job'); told = true; }
    await new Promise((r) => setTimeout(r, 3000));
  }
  fs.writeFileSync(path.join(LOCK, 'pid'), `${process.pid} film: ${what}`);
  const began = new Date(), release = () => { if (alive(process.pid)) fs.rmSync(LOCK, { recursive: true, force: true }); };
  process.on('exit', release);
  for (const s of ['SIGINT', 'SIGTERM']) process.once(s, () => process.exit(1));
  return () => { release(); if (hung(began)) { console.log('THE CHIP HUNG during', what, '- stop and look at the kernel log'); process.exitCode = 3; } };
}
/** Did the kernel see the chip hang since then? */
export function hung(since) {
  try { return /ring \S+ timeout/.test(execFileSync('journalctl', ['-k', '--no-pager', '--since', since.toTimeString().slice(0, 8)], { encoding: 'utf8' })); } catch { return false; }
}
