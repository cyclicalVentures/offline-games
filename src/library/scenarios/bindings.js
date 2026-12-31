// Bindings for the exact publisher release in publisher.json, private to its opaque
// frame. The module mounts its root during import, so select its component before
// that call. Only custom tables receive this prelude and the additional bindings.
const scenarioEntry = `
  $_ = function ScenarioRoot() {
    const view = Oe(s => s.scenarioView);
    return view ? R.createElement(view) : null;
  };
`;
const scenarioBindings = `
  export function installScenario(create) {
    const api = {
      React: R, Board: Fy, Tile: eC, Harbor: lC, Hand: b_, Cards: v_, Dice: x_, Pass: O_,
      BuildMenu: k_, Crown: $n, Package: Tg, WifiOff: mo, Users: ho, Messages: Ld, Help: xg,
      Trade: hg, Discard: E_, Card: N_, Log: Pb, Chat: __, Bank: Rb, icons: rr, tileSize: Jt,
      player: j5, specs: zn, play: Fk, buy: T5, distribute: vk, center: Tl, colors: jt, rates: vl
    };
    const table = create(api);
    sC = ({onVertexClick}) => onVertexClick();
    eC = table.Tile;
    Oe.getState().initLobby();
    Oe.setState({scenarioView: table.App});
  }
`;
