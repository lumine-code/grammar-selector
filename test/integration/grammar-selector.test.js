const { describe, beforeEach, it } = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

describe("GrammarSelector", () => {
  let [editor, textGrammar, jsGrammar] = [];

  beforeEach(async () => {
    globalThis.attachToDOM(lumine.views.getView(lumine.workspace));
    lumine.config.set("grammar-selector.showOnRightSideOfStatusBar", false);

    await lumine.packages.activatePackage("status-bar");
    await lumine.packages.activatePackage("grammar-selector");
    await lumine.packages.activatePackage("language-text");
    await lumine.packages.activatePackage("language-javascript");

    editor = await lumine.workspace.open(
      path.join(__dirname, "../../spec", "fixtures", "sample.js"),
    );

    textGrammar = lumine.grammars.grammarForScopeName("text.plain");
    assert.ok(textGrammar);
    jsGrammar = lumine.grammars.grammarForScopeName("source.js");
    assert.ok(jsGrammar);
    assert.equal(editor.getGrammar(), jsGrammar);
  });

  it("cancels a second toggle before the first grammar list has been rendered", async (t) => {
    const pkg = lumine.packages.getActivePackage("grammar-selector");
    const View = require(path.join(pkg.path, "lib/grammar-list-view.js"));
    const view = new View();
    const pending = Promise.withResolvers();
    t.after(() => view.destroy());
    const update = t.mock.method(view.selectList, "update", () => pending.promise);
    const show = t.mock.method(view.selectListHost, "show", async () => {});
    const event = { context: { documentItem: editor, embeddedEditor: editor } };
    const first = view.toggle(event);
    const second = view.toggle(event);
    pending.resolve();
    await Promise.all([first, second]);
    assert.equal(update.mock.callCount(), 1);
    assert.equal(show.mock.callCount(), 0);
    assert.ok(view.editor == null);
  });

  describe("when grammar-selector:show is triggered", () =>
    it("displays a list of all the available grammars", async (t) => {
      const grammars = lumine.grammars.getGrammars();
      const withInjection = [
        ...grammars,
        { scopeName: "source.unnamed-injection", type: "tree-sitter", fileTypes: [] },
      ];
      t.mock.method(lumine.grammars, "getGrammars", () => withInjection);
      const grammarView = (await getGrammarView(editor)).getElement();

      let allGrammars = lumine.grammars.getGrammars().filter((g) => g.name);

      // "Auto Detect" and "None" are built-in choices outside the parser registry.
      assert.equal(
        grammarView.querySelectorAll("li:not(.select-list-separator)").length,
        allGrammars.length + 2,
      );
      assert.equal(
        grammarView.querySelectorAll("li:not(.select-list-separator)")[0].textContent,
        "Auto Detect",
      );
      assert.ok(!grammarView.textContent.includes("source.unnamed-injection"));
      const noGrammarRows = Array.from(grammarView.querySelectorAll("li")).filter(
        (li) => li.dataset.grammar === "None",
      );
      assert.equal(noGrammarRows.length, 1);
      assert.equal(noGrammarRows[0].textContent, "None");
    }));

  describe("when the query matches a grammar", () =>
    it("marks the matched characters in the rendered row", async () => {
      const view = await getGrammarView(editor);
      await view.setQuery("jav");

      const matched = view.getElement().querySelectorAll("li .character-match");
      assert.ok(matched.length > 0);
      // The row highlights the grammar name it is showing, not the raw query.
      assert.equal(
        Array.from(matched).every((span) => "JavaScript".includes(span.textContent)),
        true,
      );
    }));

  describe("when a grammar is selected", () =>
    it("sets the new grammar on the editor", async () => {
      const grammarView = await getGrammarView(editor);
      await grammarView.selectItemById(textGrammar.scopeName);
      await grammarView.confirmSelection();
      assert.equal(editor.getGrammar(), textGrammar);
    }));

  describe("when auto-detect is selected", () => {
    it("restores the auto-detected grammar on the editor", async () => {
      let grammarView = await getGrammarView(editor);
      await grammarView.selectItemById(textGrammar.scopeName);
      await grammarView.confirmSelection();
      assert.equal(editor.getGrammar(), textGrammar);
      grammarView = await getGrammarView(editor);
      await grammarView.selectItemById("auto-detect");
      await grammarView.confirmSelection();
      let currentGrammar = editor.getGrammar();
      assert.equal(currentGrammar.scopeName, "source.js");
      assert.equal(currentGrammar.constructor.name, "TreeSitterGrammar");

      grammarView = await getGrammarView(editor);
      expectGrammarSelection(grammarView, "JavaScript", true);
      assert.equal(grammarView.getSelectedItem().id, "auto-detect");
    });
  });

  describe("automatic and manual grammar selection", () => {
    it("marks Auto Detect as active and identifies the effective grammar separately", async () => {
      const grammarView = await getGrammarView(editor);

      assert.equal(lumine.grammars.getAssignedLanguageId(editor.getBuffer()), undefined);
      expectGrammarSelection(grammarView, "JavaScript", true);
      assert.equal(grammarView.getSelectedItem().id, "auto-detect");
      assert.equal(grammarView.getElement().querySelectorAll("li.selected").length, 1);
    });

    it("distinguishes a manual override from Auto Detect when the grammar does not change", async () => {
      let grammarView = await getGrammarView(editor);
      await grammarView.selectItemById(jsGrammar.scopeName);
      await grammarView.confirmSelection();
      assert.equal(editor.getGrammar(), jsGrammar);
      assert.equal(lumine.grammars.getAssignedLanguageId(editor.getBuffer()), jsGrammar.scopeName);

      grammarView = await getGrammarView(editor);
      expectGrammarSelection(grammarView, "JavaScript");
      assert.equal(grammarView.getSelectedItem(), jsGrammar);
      assert.equal(grammarView.getElement().querySelectorAll("li.selected").length, 1);
      await grammarView.selectItemById("auto-detect");
      await grammarView.confirmSelection();
      assert.equal(editor.getGrammar(), jsGrammar);
      assert.equal(lumine.grammars.getAssignedLanguageId(editor.getBuffer()), undefined);

      grammarView = await getGrammarView(editor);
      expectGrammarSelection(grammarView, "JavaScript", true);
      assert.equal(grammarView.getSelectedItem().id, "auto-detect");
    });

    it("clears the previous search before restoring the opening selection", async () => {
      let grammarView = await getGrammarView(editor);
      await grammarView.setQuery("plain");
      await grammarView.selectItemById(textGrammar.scopeName);
      await grammarView.confirmSelection();

      grammarView = await getGrammarView(editor);
      assert.equal(grammarView.getQuery(), "");
      expectGrammarSelection(grammarView, "Plain Text");
      assert.equal(grammarView.getSelectedItem(), textGrammar);
      await grammarView.selectItemById("auto-detect");
      await grammarView.confirmSelection();

      grammarView = await getGrammarView(editor);
      await grammarView.setQuery("jav");
      grammarView.requestCancel();

      grammarView = await getGrammarView(editor);
      assert.equal(grammarView.getQuery(), "");
      assert.equal(grammarView.getSelectedItem().id, "auto-detect");
    });

    it("marks Auto Detect and Plain Text for an automatically assigned untitled editor", async () => {
      editor = await lumine.workspace.open();
      assert.equal(editor.getGrammar(), textGrammar);

      const grammarView = await getGrammarView(editor);
      expectGrammarSelection(grammarView, "Plain Text", true);
      assert.equal(grammarView.getSelectedItem().id, "auto-detect");
    });
  });

  describe("when the editor's current grammar is the null grammar", () => {
    it("identifies None as the effective grammar while Auto Detect remains selected", async () => {
      editor.setGrammar(lumine.grammars.nullGrammar);
      const view = await getGrammarView(editor);
      expectGrammarSelection(view, "None", true);
      assert.equal(view.getSelectedItem().id, "auto-detect");
    });

    it("keeps None with Auto Detect above the separator", async () => {
      editor.setGrammar(lumine.grammars.nullGrammar);
      const view = await getGrammarView(editor);
      view.getElement().querySelector("ol.list-group").style.maxHeight = "20px";
      await conditionPromise(() => view.getElement().querySelector(".select-list-separator"));
      const separator = view.getElement().querySelector(".select-list-separator");
      assert.equal(separator.previousElementSibling.textContent, "None");
    });

    it("selects None explicitly and restores the detected language with Auto Detect", async () => {
      let view = await getGrammarView(editor);
      await view.setQuery("none");
      assert.deepEqual(view.getDisplayedItems(), [lumine.grammars.nullGrammar]);
      await view.confirmSelection();

      assert.equal(editor.getGrammar(), lumine.grammars.nullGrammar);
      assert.equal(
        lumine.grammars.getAssignedLanguageId(editor.getBuffer()),
        lumine.grammars.nullGrammar.scopeName,
      );

      view = await getGrammarView(editor);
      expectGrammarSelection(view, "None");
      assert.equal(view.getSelectedItem(), lumine.grammars.nullGrammar);
      await view.selectItemById("auto-detect");
      await view.confirmSelection();

      assert.equal(editor.getGrammar(), jsGrammar);
      assert.equal(lumine.grammars.getAssignedLanguageId(editor.getBuffer()), undefined);
      view = await getGrammarView(editor);
      expectGrammarSelection(view, "JavaScript", true);
    });
  });

  describe("the current grammar's place in the list", () => {
    it("preserves the natural grammar order without a separator when the list fits", async (t) => {
      t.mock.method(lumine.grammars, "getGrammars", () => [jsGrammar, textGrammar]);
      const view = await getGrammarView(editor);
      const scroller = view.getElement().querySelector("ol.list-group");
      scroller.style.maxHeight = "1000px";
      await view.update({});

      assert.deepEqual(
        view.getDisplayedItems().map((grammar) => grammar.name),
        ["Auto Detect", "None", "Plain Text", "JavaScript"],
      );
      assert.equal(view.getElement().querySelector(".select-list-separator"), null);
      expectGrammarSelection(view, "JavaScript", true);
    });

    it("hoists the effective grammar only while the viewport overflows", async (t) => {
      t.mock.method(lumine.grammars, "getGrammars", () => [jsGrammar, textGrammar]);
      const view = await getGrammarView(editor);
      const scroller = view.getElement().querySelector("ol.list-group");
      const separator = () => view.getElement().querySelector(".select-list-separator");
      scroller.style.maxHeight = "30px";
      await conditionPromise(() => view.getDisplayedItems()[1] === jsGrammar);
      // The list model changes before the viewport's DOM is rendered.
      await conditionPromise(separator, "the overflow separator to render");

      expectGrammarSelection(view, "JavaScript", true);
      scroller.style.maxHeight = "1000px";
      await conditionPromise(() => view.getDisplayedItems()[1] === lumine.grammars.nullGrammar);
      await conditionPromise(() => !separator(), "the overflow separator to be removed");

      expectGrammarSelection(view, "JavaScript", true);
      assert.equal(view.getSelectedItem().id, "auto-detect");
    });

    it("sits directly under Auto Detect, with a rule below it", async () => {
      const view = await getGrammarView(editor);
      view.getElement().querySelector("ol.list-group").style.maxHeight = "20px";
      await conditionPromise(() => view.getDisplayedItems()[1] === editor.getGrammar());
      await conditionPromise(
        () => view.getElement().querySelector(".select-list-separator"),
        "the overflow separator to render",
      );
      const displayedItems = view.getDisplayedItems();

      assert.equal(displayedItems[0].name, "Auto Detect");
      assert.equal(displayedItems[1], editor.getGrammar());

      const separator = view.getElement().querySelector(".select-list-separator");
      assert.equal(separator.previousElementSibling.dataset.grammar, editor.getGrammar().name);
      assert.equal(separator.previousElementSibling.classList.contains("auto-selected"), true);
      assert.equal(separator.previousElementSibling.classList.contains("active"), false);
    });

    it("drops the rule once a query ranks the rows instead", async () => {
      const view = await getGrammarView(editor);
      await view.setQuery("jav");

      assert.equal(view.getElement().querySelector(".select-list-separator"), null);
    });
  });

  describe("when editor is untitled", () =>
    it("sets the new grammar on the editor", async () => {
      editor = await lumine.workspace.open();
      assert.notEqual(editor.getGrammar(), jsGrammar);

      const grammarView = await getGrammarView(editor);
      await grammarView.selectItemById(jsGrammar.scopeName);
      await grammarView.confirmSelection();
      assert.equal(editor.getGrammar(), jsGrammar);
    }));

  describe("when dispatched from an embedded editor that is not the active pane item", () =>
    it("targets the editor hosting the dispatch, not the active pane item", async () => {
      // A notebook cell's editor is a real `lumine-text-editor` living inside
      // another pane item, so the active text editor is never the one asked.
      const embedded = lumine.workspace.buildTextEditor({ autoHeight: true });
      const registration = lumine.textEditors.add(embedded, { role: "fragment" });
      const element = embedded.getElement();
      lumine.views.getView(lumine.workspace).appendChild(element);

      try {
        assert.equal(lumine.workspace.getActiveTextEditor(), editor);
        const activeGrammarBefore = editor.getGrammar();

        const grammarView = await getGrammarView(embedded);
        await grammarView.selectItemById(textGrammar.scopeName);
        await grammarView.confirmSelection();

        assert.equal(embedded.getGrammar(), textGrammar);
        assert.equal(editor.getGrammar(), activeGrammarBefore);
      } finally {
        registration.dispose();
        element.remove();
        embedded.destroy();
      }
    }));

  describe("Status bar grammar label", () => {
    let [grammarStatus, grammarTile, statusBar] = [];

    beforeEach(async () => {
      statusBar = document.querySelector("status-bar");
      grammarTile = statusBar
        .getLeftTiles()
        .find((tile) => tile.getItem()?.classList?.contains("grammar-status"));
      grammarStatus = grammarTile.getItem();

      // Wait for status bar service hook to fire
      while (!grammarStatus || !grammarStatus.textContent) {
        await lumine.views.getNextUpdatePromise();
        grammarStatus = document.querySelector(".grammar-status");
      }
    });

    it("displays the name of the current grammar", () => {
      assert.equal(grammarStatus.textContent, "JavaScript");
      assert.equal(
        getTooltipText(grammarStatus),
        "Uses the JavaScript grammar. Click to select a grammar.",
      );
      assert.equal(
        getTooltipKeyBinding(grammarStatus),
        process.platform === "darwin" ? "⌘K L" : "Ctrl+K L",
      );
    });

    it("displays the embedded editor's grammar for an item that reports one", async () => {
      // The shape a notebook has: not a text editor itself, but naming the
      // active cell's editor through the workspace's item protocol.
      const embedded = lumine.workspace.buildTextEditor({ autoHeight: true });
      embedded.setGrammar(textGrammar);
      const item = document.createElement("div");
      item.getTitle = () => "Embedded Host";
      item.canCopy = () => false;
      item.getActiveEmbeddedTextEditor = () => embedded;
      item.onDidChangeActiveTextEditors = () => ({ dispose() {} });

      try {
        lumine.workspace.getCenter().getActivePane().activateItem(item);
        await lumine.views.getNextUpdatePromise();

        assert.equal(lumine.workspace.getActiveTextEditor(), undefined);
        assert.equal(grammarStatus.textContent, "Plain Text");
        assert.equal(grammarStatus.style.display, "");
      } finally {
        lumine.workspace.getCenter().getActivePane().activateItem(editor);
        await lumine.views.getNextUpdatePromise();
        embedded.destroy();
      }
    });

    it("distinguishes None from Plain Text and describes the absence of a grammar", async () => {
      lumine.grammars.assignGrammar(editor, lumine.grammars.nullGrammar);
      await lumine.views.getNextUpdatePromise();

      assert.equal(grammarStatus.textContent, "None");
      assert.ok(isVisible(grammarStatus));
      assert.equal(
        getTooltipText(grammarStatus),
        "No grammar is selected. Click to select a grammar.",
      );

      lumine.grammars.assignGrammar(editor, textGrammar);
      await lumine.views.getNextUpdatePromise();

      assert.equal(grammarStatus.textContent, "Plain Text");
      assert.ok(isVisible(grammarStatus));
      assert.equal(
        getTooltipText(grammarStatus),
        "Uses the Plain Text grammar. Click to select a grammar.",
      );
    });

    it("hides the label when the current grammar is null", async (t) => {
      globalThis.attachToDOM(editor.getElement());
      t.mock.method(editor, "getGrammar", () => null);
      editor.setGrammar(lumine.grammars.nullGrammar);
      await lumine.views.getNextUpdatePromise();
      assert.equal(grammarStatus.offsetHeight, 0);
    });

    describe("when the grammar-selector.showOnRightSideOfStatusBar setting changes", () =>
      it("moves the item to the preferred side of the status bar", () => {
        assert.ok(
          statusBar
            .getLeftTiles()
            .map((tile) => tile.getItem())
            .includes(grammarStatus),
        );
        assert.ok(
          !statusBar
            .getRightTiles()
            .map((tile) => tile.getItem())
            .includes(grammarStatus),
        );

        lumine.config.set("grammar-selector.showOnRightSideOfStatusBar", true);

        assert.ok(
          !statusBar
            .getLeftTiles()
            .map((tile) => tile.getItem())
            .includes(grammarStatus),
        );
        assert.ok(
          statusBar
            .getRightTiles()
            .map((tile) => tile.getItem())
            .includes(grammarStatus),
        );

        lumine.config.set("grammar-selector.showOnRightSideOfStatusBar", false);

        assert.ok(
          statusBar
            .getLeftTiles()
            .map((tile) => tile.getItem())
            .includes(grammarStatus),
        );
        assert.ok(
          !statusBar
            .getRightTiles()
            .map((tile) => tile.getItem())
            .includes(grammarStatus),
        );
      }));

    describe("when the editor's grammar changes", () =>
      it("displays the new grammar of the editor", async () => {
        editor.setGrammar(lumine.grammars.grammarForScopeName("text.plain"));
        await lumine.views.getNextUpdatePromise();

        assert.equal(grammarStatus.textContent, "Plain Text");
        assert.equal(
          getTooltipText(grammarStatus),
          "Uses the Plain Text grammar. Click to select a grammar.",
        );
      }));

    describe("when clicked", () =>
      it("shows the grammar selector modal", (t) => {
        const dispatch = t.mock.method(lumine.commands, "dispatch");
        grammarStatus.click();
        globalThis.assertCalledWith(dispatch, grammarStatus, "grammar-selector:show");
      }));

    describe("when the package is deactivated", () => {
      it("removes the view", async (t) => {
        t.mock.method(grammarTile, "destroy", () => {});
        await lumine.packages.deactivatePackage("grammar-selector");
        assert.ok(grammarTile.destroy.mock.callCount() > 0);
      });

      it("cancels a pending label update", async (t) => {
        const updateSubscription = { dispose: t.mock.fn() };
        t.mock.method(lumine.views, "updateDocument", () => updateSubscription);

        editor.setGrammar(lumine.grammars.nullGrammar);
        await lumine.packages.deactivatePackage("grammar-selector");

        assert.ok(updateSubscription.dispose.mock.callCount() > 0);
      });
    });
  });
});

function getTooltipText(element) {
  const tooltipElement = getTooltipElement(element);
  tooltipElement.querySelector(".key-bindings")?.remove();
  return tooltipElement.textContent.trim();
}

function expectGrammarSelection(view, grammarName, isAutoDetect = false) {
  const element = view.getElement();
  const activeRows = Array.from(element.querySelectorAll("li.active"));
  const automaticRows = Array.from(element.querySelectorAll("li.auto-selected"));
  assert.deepEqual(
    activeRows.map((row) => row.dataset.grammar),
    [isAutoDetect ? "Auto Detect" : grammarName],
  );
  assert.deepEqual(
    automaticRows.map((row) => row.dataset.grammar),
    isAutoDetect ? [grammarName] : [],
  );
}

function getTooltipKeyBinding(element) {
  return getTooltipElement(element).querySelector(".keystroke")?.textContent;
}

function getTooltipElement(element) {
  const [tooltip] = lumine.tooltips.findTooltips(element);
  const tooltipElement = document.createElement("div");
  tooltipElement.innerHTML = tooltip.getTitle();
  return tooltipElement;
}

async function getGrammarView(editor) {
  let timeout = setTimeout(() => {
    throw new Error("Timeout");
  }, 5000);
  lumine.commands.dispatch(editor.getElement(), "grammar-selector:show");
  await conditionPromise(() => lumine.workspace.getModalPanels()[0]?.isVisible());
  const view = lumine.workspace.getModalPanels()[0].getItem();
  await view.update({});
  clearTimeout(timeout);
  return view;
}

function isVisible(element) {
  return element.offsetWidth !== 0 || element.offsetHeight !== 0;
}
