const { beforeEach, describe, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
beforeEach((t) => {
  for (const method of ["openExternal", "openPath", "showItemInFolder", "openApplication"])
    t.mock.method(lumine.shell, method, async () => {});
  t.mock.method(lumine.application, "openWindow", async () => {});
});

describe("Grammar picker editor ownership", () => {
  let editor, other, list;
  beforeEach(async () => {
    globalThis.attachToDOM(lumine.workspace.getElement());
    if (lumine.packages.isPackageLoaded("grammar-selector"))
      await lumine.packages.unloadPackage("grammar-selector");
    await lumine.packages.activatePackage("grammar-selector");
    await lumine.packages.activatePackage("language-text");
    editor = await lumine.workspace.open();
    editor.setText("owned grammar target");
    other = await lumine.workspace.open(undefined, { split: "right" });
    await lumine.commands.dispatch(editor.getElement(), "grammar-selector:show");
    await conditionPromise(() =>
      lumine.workspace.getModalPanels().some((item) => item.isVisible()),
    );
    const panel = lumine.workspace.getModalPanels().find((item) => item.isVisible());
    assert.notEqual(panel, undefined);
    list = panel.getItem();
    await list.selectItemById("auto-detect");
  });

  afterEach(async () => {
    if (lumine.packages.isPackageLoaded("grammar-selector"))
      await lumine.packages.unloadPackage("grammar-selector");
    editor?.destroy();
    other?.destroy();
    await lumine.fileWatchClient.settlePendingTeardown();
    editor = other = list = null;
  });

  const visible = () =>
    lumine.workspace
      .getModalPanels()
      .some((panel) => panel.isVisible() && panel.getItem() === list);

  it("dismisses the picker when its original editor is destroyed", async () => {
    const buffer = editor.getBuffer();
    editor.destroy();
    assert.equal(buffer.isDestroyed(), true);
    assert.equal(visible(), false);
    assert.equal(other.isDestroyed(), false);
  });

  it("assigns automatic grammar and closes for a live original editor", async () => {
    assert.equal(visible(), true);
    await list.confirmSelection();
    assert.equal(editor.isDestroyed(), false);
    assert.equal(visible(), false);
    assert.equal(lumine.grammars.getAssignedLanguageId(editor.getBuffer()), undefined);
  });

  it("applies repeated choices to its opening editor and releases it on dismissal", async () => {
    await list.runAction("select-list:toggle-keep-open");
    await list.selectItemById("text.plain");
    await list.confirmSelection();
    assert.equal(visible(), true);
    assert.equal(lumine.grammars.getAssignedLanguageId(editor.getBuffer()), "text.plain");
    assert.equal(list.getElement().querySelector("li.active").dataset.grammar, "Plain Text");

    await list.selectItemById("auto-detect");
    await list.confirmSelection();
    assert.equal(visible(), true);
    assert.equal(lumine.grammars.getAssignedLanguageId(editor.getBuffer()), undefined);
    assert.equal(lumine.grammars.getAssignedLanguageId(other.getBuffer()), undefined);
    assert.equal(list.getElement().querySelector("li.active").dataset.grammar, "Auto Detect");

    editor.destroy();
    assert.equal(visible(), false);
  });
});
