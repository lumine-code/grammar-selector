const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
describe("grammar-selector status action menu", () => {
  let editor;
  const tile = () => lumine.workspace.getElement().querySelector(".grammar-status");
  beforeEach(async () => {
    globalThis.attachToDOM(lumine.workspace.getElement());
    await lumine.packages.activatePackage("status-bar");
    await lumine.packages.activatePackage("grammar-selector");
    editor = await lumine.workspace.open();
    editor.setText("first\nsecond\n");
    await conditionPromise(() => tile() && tile().style.display !== "none");
    await lumine.views.getNextUpdatePromise();
    editor.getElement().focus();
  });
  afterEach(async () => {
    await lumine.workspace.discardEditorWindows();
    await lumine.packages.deactivatePackage("grammar-selector");
  });

  it("shows the editor's owned shortcut in the menu and its HTML row", async () => {
    const element = tile();
    const menu = lumine.contextMenu.templateForElement(element);
    const label = process.platform === "darwin" ? "⌘K L" : "Ctrl+K L";
    assert.equal(menu[0].keyBindingLabel, label);
    const popup = lumine.contextMenu.show(element, menu);
    try {
      assert.equal(popup.element.querySelector(".menu-item-keystroke").textContent, label);
    } finally {
      popup.close();
    }
    const preview = document.createElement("div");
    preview.tabIndex = -1;
    await lumine.workspace.open({
      getTitle: () => "Preview",
      element: preview,
    });
    preview.focus();
    assert.equal(lumine.contextMenu.templateForElement(element)[0].keyBindingLabel, undefined);
  });

  it("looks up shortcuts in the tile's window rather than the main editor", async () => {
    const extra = await lumine.workspace.openEditorWindow({ show: false });
    const other = lumine.workspace.buildTextEditor();
    other.getElement().setAttribute("data-menu-owner", "remote");
    extra.getEditorContainer().getActivePane().activateItem(other, { activatePane: true });
    const keys = lumine.keymaps.add(
      "grammar-status-owner-spec",
      {
        'lumine-text-editor[data-menu-owner="remote"]': { "ctrl-alt-1": "grammar-selector:show" },
      },
      100,
    );
    try {
      other.getElement().focus();
      const remote = extra.getElement().querySelector(".grammar-status");
      assert.equal(
        lumine.contextMenu.templateForElement(remote)[0].keyBindingLabel,
        process.platform === "darwin" ? "⌃⌥1" : "Ctrl+Alt+1",
      );
      assert.equal(
        lumine.contextMenu.templateForElement(tile())[0].keyBindingLabel,
        process.platform === "darwin" ? "⌘K L" : "Ctrl+K L",
      );
    } finally {
      keys.dispose();
    }
  });

  it("offers the primary mouse action and ignores right button clicks", (t) => {
    const element = tile();
    assert.equal(element.hasAttribute("data-context-menu-boundary"), true);
    const commands = lumine.contextMenu.templateForElement(element).map((item) => item.command);
    assert.ok(commands.includes("grammar-selector:show"));
    const [tooltip] = lumine.tooltips.findTooltips(element);
    assert.ok(tooltip.getTitle().includes("Click to"));
    assert.ok(!tooltip.getTitle().includes("tooltip-composite"));
    const dispatch = t.mock.method(lumine.commands, "dispatch", () => {});
    element.dispatchEvent(new MouseEvent("click", { button: 2, bubbles: true }));
    lumine.contextMenu.templateForElement(element);
    assert.equal(dispatch.mock.callCount(), 0);
    element.click();
    assert.deepEqual(
      dispatch.mock.calls.map((call) => call.arguments),
      [[element, "grammar-selector:show"]],
    );
  });

  it("retires the tile click handler and its menu on deactivation", async (t) => {
    const element = tile();
    await lumine.packages.deactivatePackage("grammar-selector");
    const dispatch = t.mock.method(lumine.commands, "dispatch", () => {});
    element.click();
    assert.equal(dispatch.mock.callCount(), 0);
    assert.ok(
      !lumine.contextMenu
        .templateForElement(element)
        .map((item) => item.command)
        .includes("grammar-selector:show"),
    );
  });
});
