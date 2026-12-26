const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
describe("Grammar Selector command availability", () => {
  let fragment, item, activeFragment;
  beforeEach(async () => {
    globalThis.attachToDOM(lumine.workspace.getElement());
    await lumine.packages.activatePackage("grammar-selector");
  });
  afterEach(async () => {
    await lumine.packages.deactivatePackage("grammar-selector");
    if (item) await lumine.workspace.paneForItem(item)?.destroyItem(item);
    fragment?.destroy();
    item = fragment = null;
  });
  it("declines an empty workspace without constructing or listing grammars", (t) => {
    t.mock.method(lumine.grammars, "getGrammars");
    assert.equal(
      lumine.commands.canDispatch(lumine.workspace.getElement(), "grammar-selector:show"),
      false,
    );
    assert.equal(lumine.grammars.getGrammars.mock.callCount(), 0);
  });
  it("honors the composite item's inactive fragment protocol even for a direct dormant editor target", () => {
    fragment = lumine.workspace.buildTextEditor();
    const element = document.createElement("div");
    element.appendChild(fragment.element);
    activeFragment = null;
    item = {
      element,
      getTitle: () => "Composite",
      getActiveEmbeddedTextEditor: () => activeFragment,
    };
    lumine.workspace.getCenter().getActivePane().activateItem(item);
    assert.equal(lumine.workspace.resolveCommandContext(fragment.element).embeddedEditor, fragment);
    assert.equal(lumine.commands.canDispatch(fragment.element, "grammar-selector:show"), false);
    activeFragment = fragment;
    assert.equal(lumine.commands.canDispatch(fragment.element, "grammar-selector:show"), true);
  });
});
