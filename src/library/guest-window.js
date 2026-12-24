// Runs inside an opaque-origin frame. The only outside capability it receives
// is a MessagePort. Use the application's existing local-tabs lobby.
window.addEventListener('message', async function connect(event) {
  if (event.source !== parent || event.ports.length !== 1) return;
  window.removeEventListener('message', connect);
  const port = event.ports[0];
  const { script, css, name, mode, room, clientId } = event.data;
  const storage = (entries) => {
    const store = new Map(Object.entries(entries));
    return {
      get length() {
        return store.size;
      },
      getItem(key) {
        return store.get(key) ?? null;
      },
      setItem(key, value) {
        store.set(key, String(value));
      },
      removeItem(key) {
        store.delete(key);
      },
      clear() {
        store.clear();
      },
      key(index) {
        return Array.from(store.keys())[index] ?? null;
      },
    };
  };
  const wait = async (read) => {
    for (let i = 0; i < 180; ++i) {
      const value = read();
      if (value) return value;
      await new Promise((resolve) => setTimeout(resolve, 40));
    }
    throw new Error('The local lobby did not open.');
  };
  const click = async (label) => {
    const button = await wait(() =>
      [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === label && !b.disabled),
    );
    button.click();
    await new Promise((resolve) => setTimeout(resolve, 60));
  };
  try {
    const channels = new Set();
    class LocalTabs extends EventTarget {
      constructor(name) {
        super();
        this.name = name;
        channels.add(this);
        port.postMessage({ type: 'open', name });
      }
      postMessage(data) {
        if (channels.has(this)) port.postMessage({ type: 'send', name: this.name, data });
      }
      close() {
        channels.delete(this);
        port.postMessage({ type: 'closed', name: this.name });
      }
    }
    port.onmessage = (e) => {
      for (const tab of channels) {
        if (tab.name !== e.data.name) continue;
        const msg = new MessageEvent('message', { data: e.data.data });
        tab.onmessage?.(msg);
        tab.dispatchEvent(msg);
      }
    };
    Object.defineProperties(window, {
      localStorage: {
        value: storage({ catan_lang: 'en', catan_sound_muted: 'true', catan_online_nickname: name }),
      },
      sessionStorage: { value: storage({ 'catan-web-online-client-id': clientId }) },
      BroadcastChannel: { value: LocalTabs },
      RTCPeerConnection: { value: undefined },
      webkitRTCPeerConnection: { value: undefined },
      AudioContext: { value: undefined },
      webkitAudioContext: { value: undefined },
    });
    const style = document.createElement('style');
    style.textContent = new TextDecoder().decode(css);
    document.head.appendChild(style);
    const moduleUrl = URL.createObjectURL(new Blob([script], { type: 'text/javascript' }));
    try {
      await import(moduleUrl);
    } finally {
      URL.revokeObjectURL(moduleUrl);
    }
    if (mode === 'local') {
      await click('Hotseat (Local)');
    } else {
      await click('Online');
      await click('Local Tabs');
      if (mode === 'host') await click('Create Room');
      else {
        const input = await wait(() => document.querySelector('input[placeholder="ABC234"]'));
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, room);
        input.dispatchEvent(new Event('input', { bubbles: true }));
        await wait(() => !input.form.querySelector('button').disabled);
        input.form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      }
    }
    await wait(() => document.querySelector('#root button'));
    port.postMessage({ type: 'started' });
  } catch (err) {
    port.postMessage({ type: 'error', text: err.message });
  }
});
