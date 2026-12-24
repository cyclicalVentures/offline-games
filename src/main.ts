async function mount() {
  const root = document.getElementById('app')!;
  const query = new URLSearchParams(location.search);
  const game = query.get('game');
  if (!query.has('radio') && game !== 'last-light' && !query.has('classic')) {
    const { mountLibrary } = await import('./library');
    await mountLibrary(root, game);
  } else if (!query.has('radio')) {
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
    window.addEventListener('pagehide', (event) => {
      // A frozen page can come back with its game and live channels intact.
      if (event.persisted) return;
      unmount();
      void controller.close();
    });
  } else {
    const [{ station }, { mountStation }] = await Promise.all([
      import('./station'),
      import('./station-view/station'),
    ]);
    const unmount = mountStation(root);
    window.addEventListener('pageshow', (event) => {
      if (event.persisted) location.reload();
    });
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
