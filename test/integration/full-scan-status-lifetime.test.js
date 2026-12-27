const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
const windowService = require("../../spec/helpers/window-service");
describe("grammar-selector full-scan status service lifetime", () => {
  let main, hub, consumer, bars, providers, StatusBarView;
  const tiles = (bar) =>
    [...bar.getLeftTiles(), ...bar.getRightTiles()].filter((tile) =>
      tile.getItem().matches?.(".grammar-status"),
    );
  beforeEach(async () => {
    globalThis.attachToDOM(lumine.views.getView(lumine.workspace));
    await lumine.packages.activatePackage("status-bar");
    main = (await lumine.packages.activatePackage("grammar-selector")).mainModule;
    StatusBarView = lumine.packages.getActivePackage("status-bar").mainModule.statusBar.constructor;
    await lumine.workspace.open();
    hub = new lumine.packages.serviceHub.constructor();
    consumer = hub.consume("status-bar", "^2.0.0", (bar) => main.consumeStatusBar(bar));
    bars = [];
    providers = [];
  });
  afterEach(async () => {
    consumer.dispose();
    for (const provider of providers) provider.dispose();
    await lumine.packages.deactivatePackage("grammar-selector");
    for (const bar of bars) {
      for (const tile of tiles(bar)) tile.destroy();
      bar.destroy();
    }
  });
  const provide = (bar = null) => {
    if (!bar) {
      bar = new StatusBarView();
      bars.push(bar);
      globalThis.attachToDOM(bar.element);
    }
    const provider = hub.provide("status-bar", "2.0.0", windowService(bar));
    providers.push(provider);
    return { bar, provider };
  };
  it("shares identical service payloads until the final registration is withdrawn", async () => {
    const first = provide(),
      second = provide(first.bar);
    await Promise.resolve();
    assert.equal(tiles(first.bar).length, 1);
    first.provider.dispose();
    assert.equal(tiles(first.bar).length, 1);
    second.provider.dispose();
    assert.equal(tiles(first.bar).length, 0);
  });
  it("retires every manually connected provider on package deactivation", async () => {
    const first = provide(),
      second = provide();
    await Promise.resolve();
    await lumine.packages.deactivatePackage("grammar-selector");
    assert.equal(tiles(first.bar).length, 0);
    assert.equal(tiles(second.bar).length, 0);
  });
  it("keeps a later activation's exact same-payload tile alive when the old provider is withdrawn", async () => {
    const old = provide();
    await Promise.resolve();
    await lumine.packages.deactivatePackage("grammar-selector");
    main = (await lumine.packages.activatePackage("grammar-selector")).mainModule;
    const current = provide(old.bar);
    await Promise.resolve();
    old.provider.dispose();
    assert.equal(tiles(current.bar).length, 1);
    current.provider.dispose();
    assert.equal(tiles(current.bar).length, 0);
  });

  it("cleans staged grammar views when tile creation reenters package deactivation", async (t) => {
    const bar = new StatusBarView();
    bars.push(bar);
    const add = bar.addRightTile.bind(bar);
    let staged;
    t.mock.method(bar, "addRightTile", (options) => {
      staged = options.item;
      const tile = add(options);
      main.deactivate();
      return tile;
    });
    globalThis.attachToDOM(bar.element);
    const lease = main.consumeStatusBar(windowService(bar));
    await Promise.resolve();
    assert.equal(tiles(bar).length, 0);
    assert.deepEqual(lumine.tooltips.findTooltips(staged), []);
    lease.dispose();
  });

  it("applies side configuration once to every distinct live bar", async () => {
    const first = provide(),
      second = provide();
    await Promise.resolve();
    lumine.config.set("grammar-selector.showOnRightSideOfStatusBar", false);
    for (const { bar } of [first, second]) {
      assert.equal(
        bar.getLeftTiles().filter((tile) => tile.getItem().matches?.(".grammar-status")).length,
        1,
      );
      assert.equal(
        bar.getRightTiles().filter((tile) => tile.getItem().matches?.(".grammar-status")).length,
        0,
      );
    }
    lumine.config.set("grammar-selector.showOnRightSideOfStatusBar", true);
    for (const { bar } of [first, second]) {
      assert.equal(
        bar.getLeftTiles().filter((tile) => tile.getItem().matches?.(".grammar-status")).length,
        0,
      );
      assert.equal(
        bar.getRightTiles().filter((tile) => tile.getItem().matches?.(".grammar-status")).length,
        1,
      );
    }
    lumine.config.unset("grammar-selector.showOnRightSideOfStatusBar");
  });

  it("does not destroy a replacement picker created while an old tile is disposed", async (t) => {
    const hosts = [],
      add = lumine.workspace.addSelectList.bind(lumine.workspace);
    t.mock.method(lumine.workspace, "addSelectList", (...args) => {
      const host = add(...args);
      hosts.push(host);
      return host;
    });
    const workspace = lumine.views.getView(lumine.workspace);
    lumine.commands.dispatch(workspace, "grammar-selector:show");
    await globalThis.conditionPromise(() => hosts[0]?.isVisible());
    hosts[0].cancel();
    const entry = provide();
    const tile = tiles(entry.bar)[0],
      destroy = tile.destroy.bind(tile);
    let currentLease;
    t.mock.method(tile, "destroy", () => {
      main.activate();
      lumine.commands.dispatch(workspace, "grammar-selector:show");
      currentLease = main.consumeStatusBar(windowService(entry.bar));
      destroy();
    });
    main.deactivate();
    await Promise.resolve();
    assert.equal(hosts.length, 2);
    if (hosts[1]) await globalThis.conditionPromise(() => hosts[1].isVisible());
    assert.equal(hosts[1]?.isVisible(), true);
    assert.equal(tiles(entry.bar).length, 1);
    currentLease.dispose();
  });

  it("keeps only the newer side's tile when creation changes side configuration", async (t) => {
    const bar = new StatusBarView();
    bars.push(bar);
    globalThis.attachToDOM(bar.element);
    const add = bar.addRightTile.bind(bar);
    let changed = false;
    t.mock.method(bar, "addRightTile", (options) => {
      const tile = add(options);
      if (!changed) {
        changed = true;
        lumine.config.set("grammar-selector.showOnRightSideOfStatusBar", false);
      }
      return tile;
    });
    const lease = main.consumeStatusBar(windowService(bar));
    assert.equal(tiles(bar).length, 1);
    assert.equal(bar.getLeftTiles().length, 1);
    assert.equal(bar.getRightTiles().length, 0);
    assert.equal(bar.leftPanel.querySelector(".grammar-status")?.isConnected, true);
    lumine.config.set("grammar-selector.showOnRightSideOfStatusBar", true);
    assert.equal(tiles(bar).length, 1);
    assert.equal(bar.getLeftTiles().length, 0);
    assert.equal(bar.getRightTiles().length, 1);
    assert.equal(bar.rightPanel.querySelector(".grammar-status")?.isConnected, true);
    lease.dispose();
    assert.equal(tiles(bar).length, 0);
    lumine.config.unset("grammar-selector.showOnRightSideOfStatusBar");
  });

  it("waits for a visible bar and reconnects only the live activation", async () => {
    const bar = lumine.packages.getActivePackage("status-bar").mainModule.statusBar;
    const visible = lumine.config.get("status-bar.isVisible");
    try {
      lumine.config.set("status-bar.isVisible", false);
      await lumine.packages.deactivatePackage("grammar-selector");
      main = (await lumine.packages.activatePackage("grammar-selector")).mainModule;
      assert.equal(tiles(bar).length, 0);
      await lumine.packages.deactivatePackage("grammar-selector");
      main = (await lumine.packages.activatePackage("grammar-selector")).mainModule;
      assert.equal(tiles(bar).length, 0);
      lumine.config.set("status-bar.isVisible", true);
      assert.equal(tiles(bar).length, 1);
      const [tile] = tiles(bar);
      lumine.config.set("status-bar.isVisible", false);
      lumine.config.set("status-bar.isVisible", true);
      assert.deepEqual(tiles(bar), [tile]);
    } finally {
      lumine.config.set("status-bar.isVisible", visible);
    }
  });

  it("ignores a delayed window factory after its delivery retires", () => {
    let mount;
    const delivery = { live: true };
    const bar = new StatusBarView();
    bars.push(bar);
    const lease = main.consumeStatusBar(
      {
        observeWindows(create) {
          mount = create;
          return { dispose() {} };
        },
      },
      delivery,
    );
    delivery.live = false;
    const late = mount(bar, { editorContainer: lumine.workspace });
    try {
      assert.equal(tiles(bar).length, 0);
    } finally {
      late.dispose();
      lease.dispose();
    }
  });
});
