async function mount() {
  const root = document.getElementById('app')!;
  const query = new URLSearchParams(location.search);
  if (!query.has('radio')) {
    let store: Storage | undefined;
    try {
      store = window.localStorage;
    } catch {
      /* Play can continue without a save. */
    }
    const [{ FleetController }, { mountFleet }, { openAcousticRoom }] = await Promise.all([
      import('./games/naval/fleet/controller'),
      import('./games/naval/fleet/ui'),
      import('./net/acoustic-room'),
    ]);
    const controller = new FleetController(async (role,name,game,options,changed) => {
      const open = options.transport === 'wifi' ? (await import('./net/wifi-room')).openWifiRoom : openAcousticRoom;
      return open(role,name,game,options,changed);
    }, store),
      unmount = mountFleet(root, controller);
    window.addEventListener(
      'pagehide',
      () => {
        unmount();
        void controller.close();
      },
      { once: true },
    );
  } else {
    const [{ station }, { mountStation }] = await Promise.all([
      import('./station'),
      import('./station-view/station'),
    ]);
    const unmount = mountStation(root);
    window.addEventListener(
      'pagehide',
      () => {
        unmount();
        void station.stop();
      },
      { once: true },
    );
  }
}

void mount();
window.addEventListener('pageshow', (event) => {
  if (event.persisted) location.reload();
});
