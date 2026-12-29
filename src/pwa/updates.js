/* Inlined in the game and the independent recovery screen so an incomplete game can report its own update. */
(() => {
  const build = document.querySelector('meta[name="last-light-build"]').content;
  const scope = new URL(document.querySelector('meta[name="last-light-scope"]').content, document.baseURI);
  const recovery = () => document.body?.hasAttribute('data-update-page');
  __VERSION_LOGIC__
  let sw, registration, latest, received, offlineCopy = false, offlineFallback = false;
  let checking, attaching, serverFailed = false, didCheck = false, stall, restartTimer, preparing = '';
  let staleWorker = false;
  let status = {phase:'checking', text:'Checking for updates…', action:'Check for updates', busy:true};
  const updatedKey = 'last-light.pwa-updated';
  function justUpdated() {
    try { return sessionStorage.getItem(updatedKey) === build; } catch { return false; }
  }
  function set(phase,text,action = 'Check for updates',busy = false, done = 0,total = 0) {
    status = {phase,text,action,busy,done,total};
    for (const panel of document.querySelectorAll('app-update')) panel.paint?.();
    if (phase !== 'downloading' && phase !== 'checking') clearTimeout(stall);
  }
  function watchdog() {
    clearTimeout(stall);
    stall = setTimeout(() => {
      preparing = '';
      set('failed','The update stopped responding. Check your connection and retry.','Retry');
    },45000);
  }
  function offline() {
    didCheck = false;
    if (received?.phase === 'paused') return showPaused(received);
    if (!received && sw?.controller) {
      set('checking','Offline. Checking saved files…','Checking…',true);
      watchdog();
      send('last-light-status');
      return;
    }
    set('offline', offlineCopy ? 'Offline. This build is ready to play.' : 'Offline. Connect to finish the download.', 'Retry');
  }
  function cannotCheck() {
    if (!navigator.onLine) offline();
    else set('failed', offlineCopy ? 'Couldn’t reach the update server. This build is ready offline.' : 'Couldn’t reach the update server. Check your connection.', 'Retry');
  }
  function displayReady(version) {
    if (version !== build && !recovery()) {
      set('ready','Update ' + versionLabel(version) + ' is ready.', 'Restart');
      // A captain writing orders chooses when to restart in Menu.
      if (document.querySelector('.fl-cover, .game-library') && !document.querySelector('[role="dialog"]')) restartSoon(version);
    } else if (recovery()) {
      set('ready','Download complete. Opening your games…','Open game');
      restartSoon(version);
    } else if (!navigator.onLine) offline();
    else if (serverFailed) cannotCheck();
    else if (didCheck && latest === build) set('current', justUpdated() ? 'Updated to ' + versionLabel(build) + '. Ready offline.' : 'Up to date. Ready offline.');
    else set('checking','Offline copy ready. Checking for updates…','Check for updates',true);
  }
  function openGame(version, fallback = false) {
    if (!recovery() && !document.dispatchEvent(new Event('offline-games-restart', { cancelable: true }))) return;
    if (!fallback) {
      try { sessionStorage.setItem(updatedKey,version); } catch { /* No storage permission required. */ }
    }
    if (recovery()) {
      const query = new URLSearchParams(location.search), view = query.get('view');
      const url = new URL(view === 'map' || location.pathname.endsWith('/docs/map-study.html') ? 'docs/map-study.html' : './', scope);
      if (view === 'audio' || query.has('radio')) url.searchParams.set('radio','1');
      if (fallback) url.searchParams.set('installed','1');
      location.replace(url.href);
    } else location.reload();
  }
  function restartSoon(version) {
    clearTimeout(restartTimer);
    restartTimer = setTimeout(() => {
      if (recovery() || (!received?.peer && !document.documentElement.hasAttribute('data-wifi-lobby') &&
          document.querySelector('.fl-cover, .game-library') && !document.querySelector('[role="dialog"],dialog[open]'))) openGame(version);
    },900);
  }
  function send(type, resume = false) {
    const worker = sw?.controller ?? registration?.active;
    worker?.postMessage({type, protocol:2, resume});
  }
  function requestFiles(version, resume = false) {
    if (!navigator.onLine) { offline(); return; }
    if (preparing === version) return;
    preparing = version;
    watchdog();
    send('last-light-prepare', resume);
  }
  function showPaused(m) {
    preparing = '';
    const text = navigator.onLine ? 'Update paused. Verified files are saved.' : 'Update paused. Connect to continue.';
    set('paused', text, 'Continue', !navigator.onLine, m.done, m.total);
  }
  function message(event) {
    const m = event.data;
    if (!event.source?.scriptURL?.startsWith(scope.href)) return;
    if (m?.type === 'last-light-capabilities') {
      event.ports[0]?.postMessage({type:'last-light-inline'});
      return;
    }
    if (m?.type !== 'last-light-update') return;
    if (!m.peer && latest && latest !== m.version) {
      if (new URL(event.source.scriptURL).searchParams.get('build') === latest) {
        staleWorker = true;
        preparing = '';
        set('failed','The server is still sending the previous build. Try again in a moment.','Retry');
      }
      return;
    }
    received = m;
    offlineFallback = Boolean(m.fallback);
    if (m.previousVersion === build) offlineCopy = true;
    if (m.phase === 'paused') return showPaused(m);
    if (m.phase !== 'ready' && !navigator.onLine) {
      preparing = '';
      offline();
      return;
    }
    if (m.phase === 'ready') {
      // A ready message proves local availability, never server currency.
      preparing = '';
      offlineCopy = m.version === build || recovery();
      displayReady(m.version);
    } else if (m.phase === 'downloading') {
      preparing = m.version;
      watchdog();
      const canPause = m.protocol === 2 && offlineFallback;
      set('downloading', 'Preparing ' + versionLabel(m.version), canPause ? 'Cancel' : 'Preparing…', !canPause, m.done, m.total);
    } else if (m.phase === 'failed') {
      preparing = '';
      if (!navigator.onLine) offline();
      else {
        const reason = m.file === 'offline storage' ? 'Couldn’t save the update. Check available storage.' :
          'Couldn’t save ' + (m.file === 'Catan Web' ? 'Catan Web' : 'a game file') + '. Check your connection and retry.';
        set('failed', reason, 'Retry', false, m.done, m.total);
      }
    } else if (m.phase === 'available' && !checking && !serverFailed) requestFiles(m.version);
  }
  function watch(reg) {
    if (registration !== reg) {
      registration = reg;
      reg.addEventListener('updatefound', () => watch(reg));
    }
    const worker = reg.installing ?? reg.waiting;
    if (worker && worker !== attaching) {
      attaching = worker;
      worker.addEventListener('statechange', () => {
        const activeBuild = reg.active && new URL(reg.active.scriptURL).searchParams.get('build');
        if (worker.state === 'redundant' && worker === attaching && !reg.installing && !reg.waiting && activeBuild !== latest) {
          preparing = '';
          set('failed','The new updater didn’t start. Check your connection and retry.','Retry');
        }
        if (worker.state === 'activated') send('last-light-status');
      });
    }
  }
  async function check() {
    if (checking) return checking;
    if (status.phase === 'paused') return showPaused(received);
    const run = async () => {
      clearTimeout(restartTimer);
      preparing = '';
      serverFailed = false;
      didCheck = false;
      latest = undefined;
      if (!navigator.onLine) { offline(); send('last-light-status'); return; }
      set('checking','Checking for updates…','Checking…',true);
      watchdog();
      const abort = new AbortController(), timer = setTimeout(() => abort.abort(),12000);
      try {
        const url = new URL('version.json',scope);
        url.searchParams.set('check',String(Date.now()));
        const response = await fetch(url,{cache:'no-store',signal:abort.signal});
        if (!response.ok) throw new Error('Version check failed');
        const release = await response.json();
        if (typeof release.version !== 'string' || !/^\d+[.]\d+[.]\d+-[\w.-]+$/.test(release.version)) throw new Error('Version check failed');
        if (!numericVersion(release.version)) throw Error('Invalid release version');
        if (release.version !== build && !(compareVersion(release.version, build) > 0)) {
          // A stale CDN response must not install an older worker or claim success.
          serverFailed = true;
          set('failed','The update channel is behind this copy. Your games are still available.','Retry');
          return;
        }
        latest = release.version;
        didCheck = true;
        if (received?.version === latest && sw.controller) {
          requestFiles(latest);
          return;
        }
        if (build === latest && sw.controller && document.body.hasAttribute('data-worker-page')) {
          // This page came directly from the worker for the published build.
          // Let that worker finish, even if its first status has not arrived yet.
          send('last-light-status');
          return;
        }
        const script = new URL('sw.js',scope);
        script.searchParams.set('build',latest);
        if (staleWorker) script.searchParams.set('retry',String(Date.now()));
        staleWorker = false;
        const reg = await sw.register(script,{scope:scope.href,updateViaCache:'none'});
        watch(reg);
        if (reg.active?.scriptURL === script.href || received?.version === latest) {
          // A failed or interrupted attempt resumes from the files already saved.
          requestFiles(latest);
        } else {
          set('checking','Starting the ' + versionLabel(latest) + ' update…','Starting…',true);
          watchdog();
        }
      } catch {
        didCheck = false;
        serverFailed = true;
        cannotCheck();
        send('last-light-status');
        if (recovery() && received && received.phase !== 'ready' && navigator.onLine) requestFiles(received.version);
      } finally { clearTimeout(timer); }
    };
    checking = run().finally(() => {
      checking = undefined;
      if (received?.phase === 'available' && received.version === latest && !serverFailed) requestFiles(latest);
    });
    return checking;
  }

  function playOffline() {
    if (recovery()) openGame('', true);
    else document.querySelector('[data-peer-update] [data-close]')?.click();
  }
  function pause(play = false) {
    if (!offlineFallback || !received) return;
    if (received.protocol !== 2 || received.phase === 'paused') {
      if (play) playOffline();
      return;
    }
    const worker = sw?.controller ?? registration?.active;
    if (!worker) return cannotCheck();
    const {port1,port2} = new MessageChannel();
    const timeout = setTimeout(() => {
      port1.close();
      set('failed','Couldn’t pause the update. Try again.', 'Retry');
    }, 6000);
    port1.onmessage = ({data}) => {
      clearTimeout(timeout);
      port1.close();
      if (play && data.phase === 'paused' && data.fallback) playOffline();
    };
    worker.postMessage({type:'last-light-pause',version:received.version},[port2]);
  }
  function action() {
    if (status.phase === 'ready') openGame(received.version);
    else if (status.phase === 'downloading') pause();
    else if (status.phase === 'paused') requestFiles(received.version,true);
    else void check();
  }
  function bytes(n) {
    if (n < 1024) return n + ' B';
    return n >= 1048576 ? (n/1048576).toFixed(2)+' MiB' : Math.floor(n/1024)+' KiB';
  }
  class AppUpdate extends HTMLElement {
    connectedCallback() {
      if (!this.hasChildNodes() || !this.querySelector('button')) {
        this.innerHTML = '<div class="pwa-detail"><span role="status" aria-live="polite" aria-atomic="true"></span><progress hidden aria-label="Verified update files"></progress><small class="pwa-count" hidden></small></div><button type="button"></button>';
        this.querySelector('button').addEventListener('click', action);
      }
      this.paint();
    }
    paint() {
      this.dataset.phase = status.phase;
      this.dataset.offlineReady = String(offlineCopy);
      const label = this.querySelector('[role=status]'), button = this.querySelector('button'), bar = this.querySelector('progress');
      const inMatch = status.phase === 'ready' && document.querySelector('.fl-game, .fl-interlude');
      const paired = status.phase === 'ready' && document.documentElement.hasAttribute('data-wifi-lobby');
      const away = paired && !document.querySelector('.game-library');
      const message = inMatch ? status.text + ' Finish your match before restarting.' :
        away ? status.text + ' Return to Games to restart with your lobby.' : status.text;
      if (label.textContent !== message) label.textContent = message;
      button.textContent = status.action;
      button.disabled = status.busy || !!away;
      const count = this.querySelector('.pwa-count');
      count.hidden = bar.hidden = !status.total;
      if (!bar.hidden) {
        bar.max = status.total;
        bar.value = status.done;
        const fetched = received?.fetchedBytes ? ' · ' + bytes(received.fetchedBytes) + ' downloaded this run' : '';
        count.textContent = status.done + ' of ' + status.total + ' files verified' + fetched;
        bar.setAttribute('aria-valuetext',count.textContent);
      }
      const fallback = document.querySelector('[data-play-offline]');
      if (fallback) fallback.hidden = !offlineFallback || status.phase === 'ready' ||
          (!recovery() && received?.previousVersion !== build);
    }
  }
  customElements.define('app-update',AppUpdate);
  document.addEventListener('click', e => {
    if (e.target.closest?.('[data-play-offline]')) pause(true);
  });
  if (build === 'development') { set('development','Development build.','Local build',true); return; }
  try { sw = navigator.serviceWorker; } catch { /* Restricted browser. */ }
  if (!sw || !window.isSecureContext) { set('unsupported','Offline installation is unavailable in this browser.','Unavailable',true); return; }
  sw.addEventListener('message',message);
  sw.addEventListener('controllerchange', () => {
    preparing = '';
    send('last-light-status');
  });
  window.addEventListener('offline',offline);
  window.addEventListener('online',check);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void check();
  });
  // If this is the embedded recovery screen there is already a worker, even
  // when the version endpoint is temporarily unavailable.
  send('last-light-status');
  void check();
})();
