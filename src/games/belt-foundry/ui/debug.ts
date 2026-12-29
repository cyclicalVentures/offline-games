import { allows, onRole } from '../../../lobby/role';
import type { BeltSession } from '../shared';
import { KEEP_LOGS, MAX_BYTES, validHeader } from '../debug/format';
import { choice, enabled, failed, listLogs, removeLog, setEnabled, settled, type LogInfo } from '../debug/store';
import { bundle, destination, upload, uploadProblem } from '../debug/send';
import { button, esc, fmt, tool } from './icons';
import './debug.css';

export const disclosure = 'Local recording includes game names, map, fleet, actions, combat, visible match IPs or hostnames and host device details. Only the host can export or upload manually.';
export const defaultNotice = () => choice() === null
  ? 'Recording is now on by default. Older versions didn’t save Off. Turn it off in Debug to keep it off. ' : '';
const size = (n: number) => n < 1000 ? n + ' B' : n < 1e6 ? (n / 1000).toFixed(1) + ' kB' : (n / 1e6).toFixed(1) + ' MB';
const date = (n: number) => new Date(n).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const allowed = (session?: BeltSession) => session?.mode !== 'guest' && allows(true);

export function debugMenu(shell: HTMLElement, owner: AbortSignal, session?: BeltSession) {
  if (!allowed(session) || owner.aborted || shell.querySelector('.bf-debug')) return;
  const pane = document.createElement('dialog');
  pane.className = 'bf-debug';
  pane.setAttribute('aria-label', 'Debug');
  shell.append(pane);
  const life = new AbortController();
  const { signal } = life;
  const target = destination();
  let selected = '', active = '', note = '', confirm = false, busy = false, unavailable = false;
  let logs: LogInfo[] = [], share: File | undefined, cancelUpload: (() => void) | undefined;
  const close = () => {
    life.abort();
    pane.close();
    pane.replaceChildren();
    pane.remove();
  };
  pane.oncancel = e => { e.preventDefault(); close(); };
  owner.addEventListener('abort', close, { signal, once: true });
  onRole(signal, () => { if (!allowed(session)) close(); });
  const progress = (message: string) => {
    const status = pane.querySelector<HTMLElement>('[role=status]');
    if (status) status.textContent = message;
  };
  const current = () => logs.find(l => l.id === selected);
  function sendControl(log: LogInfo) {
    if (!target) return '<small>Upload unavailable. You can still export this log.</small>';
    if (!log.pending && log.receipt?.bytes === log.bytes) return '<small class="mint">Uploaded · Local copy kept</small>';
    const retry = log.pending;
    const label = retry ? 'Retry upload' : log.receipt ? 'Upload updated log' : 'Upload';
    return `<div class="debug-send" role="group" aria-labelledby="log-destination" aria-describedby="log-contents">
      <small id="log-destination">Send this log to <b>${esc(target.origin)}</b></small>
      <small id="log-contents">May include player names, map, ships, actions, combat, visible IP addresses or hostnames and host device details.</small>
      ${retry ? '<small class="gold">Retry sends the same data. Later play stays on this device.</small>' : ''}
      <div class="row">${button('upload', label, 'link', 'go', !navigator.onLine)}
        <small>Log · ${size(retry?.bytes ?? log.bytes)}</small></div>
    </div>`;
  }
  function detail(log: LogInfo) {
    const { header: h, interrupted, receipt } = log;
    const state = log.full ? 'Full' : log.partial ? 'Partial' : log.closed ? 'Saved' : active === log.id && session?.debugStatus === 'recording' ? 'Recording' : 'Interrupted';
    return `<div class="debug-info">
      <div class="row"><strong>${h.mode === 'warp' ? 'Warp' : 'Colony'} · ${h.role === 'host' ? 'Host' : 'Solo'}${h.practice ? ' practice' : ''}</strong>
        <span class="sky">${state}</span></div>
      <small>${esc(date(log.updated))} · Seed ${h.seed}</small>
      ${h.names?.length ? '<small>' + esc(h.names.join(' · ')) + '</small>' : ''}
      ${interrupted ? '<small class="coral">Interrupted after log tick ' + fmt(interrupted.through) + '. Resumed at ' + fmt(interrupted.resumed) + '. Events between may be missing.</small>' : ''}
      ${state === 'Interrupted' ? '<small class="coral">Later events may be missing. Resume to compare with the save.</small>' : ''}
      ${log.full || log.partial ? '<small class="coral">' + (log.full ? 'Limit reached. Later events were omitted.' : 'Some commands are unavailable for replay.') + '</small>' : ''}
      ${receipt ? '<details><summary>Receipt ' + esc(receipt.id.slice(0, 12)) + ' · ' + size(receipt.bytes) + '</summary><code>' + esc(receipt.id) + '</code></details>' : ''}
      ${confirm ? `<p>Delete this local log? ${active === log.id ? 'Recording will switch off. ' : ''}The saved match stays on this phone.</p>
        <div class="actions">${button('keep', 'Keep')}${button('erase', 'Delete log', 'clear', 'danger')}</div>` :
        `${sendControl(log)}
        <div class="actions">${button('export', 'Export', 'save')}${share ? button('share', 'Share') : ''}${button('delete', 'Delete', 'clear')}</div>`}
      <details><summary>Log details · ${size(log.bytes)}</summary>
        <small>${esc(h.build)} · Rules ${esc(h.rules)}</small>
        <p>Log ticks ${fmt(h.start)}–${fmt(log.tick)} · Save confirmed at ${fmt(log.confirmed)}</p>
        <small>Checkpoint ${fmt(log.checkpoint)} · Last command by seat ${esc(log.last.join(' / '))}</small>
      </details>
      </div>`;
  }
  function render() {
    if (signal.aborted) return;
    const log = current(), on = enabled(), offline = !navigator.onLine;
    const problem = unavailable || failed() || session?.debugStatus === 'failed';
    pane.innerHTML = `<header><h2>Debug</h2><span class="${offline ? 'gold' : 'mint'}">${offline ? 'Offline' : 'Online'}</span>
      ${tool('close', 'Close debug', 'close')}</header>
      <div class="scroll debug-body">
      <div class="debug-pref"><div><strong>Record host &amp; solo games</strong>
        ${log ? '' : `<small>${defaultNotice()}${disclosure}</small>`}</div>
        <button data-do="record" role="switch" aria-checked="${on}" aria-label="Record host and solo games">${on ? 'On' : 'Off'}</button></div>
      ${problem ? '<p class="coral" role="alert">Log storage failed. Play can continue. Free space and switch recording off and on to retry.</p>' : ''}
      <div class="debug-columns"><section><div class="row"><h3>Saved logs</h3><small>${logs.length}/${KEEP_LOGS} · ${size(logs.reduce((s, l) => s + l.bytes, 0))}</small></div>
        <small>${size(MAX_BYTES)} each. Oldest replaced when full.</small>
        <div class="debug-list">${logs.map((l, i) => `<button data-do="select:${i}" aria-pressed="${l === log}">
          <span>${l.header.mode === 'warp' ? 'Warp' : 'Colony'} · ${l.header.role === 'host' ? 'Host' : 'Solo'}<small>${esc(date(l.updated))}</small></span>
          <small>${l.pending ? 'Retry' : l.receipt?.bytes === l.bytes ? 'Uploaded' : size(l.bytes)}</small></button>`).join('') ||
          '<p>' + (unavailable ? 'Storage unavailable.' : on ? 'Start or resume a game to record.' : 'No recordings yet.') + '</p>'}</div>
        </section><section>${log ? detail(log) : '<p>Select a log to review, export or upload. Nothing uploads automatically.</p>'}
        </section></div></div>
      <p role="status" aria-live="polite">${esc(note || (offline && log ? 'Offline. Export now or return to upload.' : ''))}</p>`;
    if (log) {
      pane.querySelector('.debug-info')?.scrollIntoView({ block: 'start' });
      pane.querySelector('.debug-send')?.scrollIntoView({ block: 'nearest' });
    }
  }
  async function refresh() {
    await Promise.race([settled(), new Promise(resolve => setTimeout(resolve, 500))]);
    if (signal.aborted) return;
    let timer = 0;
    try {
      const timeout = new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(Error('Storage unavailable')), 4000);
      });
      logs = (await Promise.race([listLogs(), timeout])).filter(l => validHeader(l.header));
      active = logs.find(l => l.writer === session?.debugWriter)?.id ?? '';
      unavailable = false;
      if (!current()) selected = '';
    } catch { unavailable = true; selected = ''; logs = []; }
    finally { clearTimeout(timer); }
    render();
  }
  async function act(key: string) {
    if (key === 'close') return close();
    if (key === 'cancelUpload') return cancelUpload?.();
    if (!allowed(session) || signal.aborted || busy) return;
    const log = current();
    if (key === 'share' && share) {
      await navigator.share({ files: [share] }).catch(() => {});
      return;
    }
    note = '';
    share = undefined;
    confirm = key === 'delete';
    if (key.startsWith('select:')) {
      selected = logs[Number(key.split(':')[1])]?.id ?? '';
      render();
      return;
    }
    if (key === 'delete' || key === 'keep') return render();
    busy = true;
    pane.querySelectorAll<HTMLButtonElement>('button:not([data-do=close])').forEach(b => b.disabled = true);
    try {
      if (key === 'record') {
        const on = !enabled();
        if (!on) session?.recordDebug?.(false);
        try { setEnabled(on); }
        catch {
          note = on ? 'Couldn’t save this setting. Recording stays off.'
            : 'Recording stopped for this session. Couldn’t save Off on this device.';
          return;
        }
        if (on) session?.recordDebug?.(true);
        note = on ? !session ? 'Ready for the next host or solo game.' : session.debugStatus === 'off'
          ? 'Recording needs all guests to have the recording notice.' : session.debugStatus === 'recording' ? 'Recording this game.' : 'Check recording status.'
          : 'Recording is off.';
      } else if (log && key === 'erase') {
        if (session && log.id === active) {
          setEnabled(false);
          session.recordDebug?.(false);
          await Promise.race([settled(), new Promise(resolve => setTimeout(resolve, 500))]);
        }
        await removeLog(log.id);
        note = 'Local log deleted.';
      } else if (log && key === 'export') {
        progress('Preparing log…');
        const { file } = await bundle(log, log.bytes, signal);
        if (!allowed(session) || signal.aborted) return;
        const a = document.createElement('a');
        a.download = file.name;
        a.href = URL.createObjectURL(file);
        pane.append(a);
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
        if (navigator.canShare?.({ files: [file] })) share = file;
        note = 'Compressed log ready · ' + size(file.size);
      } else if (log && key === 'upload' && target) {
        const request = new AbortController();
        const abort = () => request.abort();
        signal.addEventListener('abort', abort, { once: true });
        let cancelled = false, phase = 'Preparing log…';
        const start = performance.now();
        const status = pane.querySelector<HTMLElement>('[role=status]')!;
        status.innerHTML = '<div class="debug-upload"><div><span></span><progress aria-label="Upload in progress"></progress></div>'
          + button('cancelUpload','Cancel') + '</div>';
        const update = () => {
          const elapsed = Math.floor((performance.now() - start) / 1000);
          status.querySelector('span')!.textContent = phase + ' · ' + Math.floor(elapsed / 60) + 'm ' + (elapsed % 60) + 's';
        };
        // fetch cannot report acknowledged bytes. Show actual elapsed time,
        // compressed size and stage, never a fabricated percent.
        cancelUpload = () => { cancelled = true; abort(); };
        const timer = setTimeout(abort, 15 * 60_000);
        const clock = setInterval(update,1000);
        try {
          const id = await upload(log, request.signal, stage => { phase = stage; update(); });
          note = 'Uploaded · Receipt ' + id.slice(0, 12);
        } catch (e) {
          note = cancelled ? 'Upload cancelled. No receipt confirmed. Your log is still here.' : uploadProblem(e);
        } finally {
          clearTimeout(timer);
          clearInterval(clock);
          cancelUpload = undefined;
          signal.removeEventListener('abort', abort);
        }
      }
    } catch {
      note = 'Couldn’t access the log. Check local storage and try again.';
    } finally {
      busy = false;
      if (!signal.aborted) await refresh();
    }
  }
  pane.onclick = event => {
    const key = (event.target as Element).closest('button')?.dataset.do;
    if (key && (key !== 'upload' || event.isTrusted)) void act(key);
  };
  for (const event of ['online', 'offline']) window.addEventListener(event, () => { if (!busy) render(); }, { signal });
  document.addEventListener('visibilitychange', () => { if (document.hidden) cancelUpload?.(); }, { signal });
  window.addEventListener('pagehide', close, { signal });
  pane.innerHTML = `<header><h2>Debug</h2>${tool('close', 'Close debug', 'close')}</header>
    <div class="debug-body">Loading saved logs…</div>`;
  pane.showModal();
  void refresh();
}
