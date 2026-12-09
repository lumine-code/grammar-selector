const path = require("path");

describe("GrammarSelector", () => {
  let [editor, textGrammar, jsGrammar] = [];

  beforeEach(async () => {
    jasmine.attachToDOM(lumine.views.getView(lumine.workspace));
    lumine.config.set("grammar-selector.showOnRightSideOfStatusBar", false);

    await lumine.packages.activatePackage("status-bar");
    await lumine.packages.activatePackage("grammar-selector");
    await lumine.packages.activatePackage("language-text");
    await lumine.packages.activatePackage("language-javascript");

    editor = await lumine.workspace.open(path.join(__dirname, "fixtures", "sample.js"));

    textGrammar = lumine.grammars.grammarForScopeName("text.plain");
    expect(textGrammar).toBeTruthy();
    jsGrammar = lumine.grammars.grammarForScopeName("source.js");
    expect(jsGrammar).toBeTruthy();
    expect(editor.getGrammar()).toBe(jsGrammar);
  });

  describe("when grammar-selector:show is triggered", () =>
    it("displays a list of all the available grammars", async () => {
      const grammars = lumine.grammars.getGrammars();
      spyOn(lumine.grammars, "getGrammars").and.returnValue([
        ...grammars,
        { scopeName: "source.unnamed-injection", type: "tree-sitter", fileTypes: [] },
      ]);
      const grammarView = (await getGrammarView(editor)).getElement();

      let allGrammars = lumine.grammars.getGrammars().filter((g) => g.name);

      // "Auto Detect" and "None" are built-in choices outside the parser registry.
      expect(grammarView.querySelectorAll("li:not(.select-list-separator)").length).toBe(
        allGrammars.length + 2,
      );
      expect(grammarView.querySelectorAll("li:not(.select-list-separator)")[0].textContent).toBe(
        "Auto Detect",
      );
      expect(grammarView.textContent).not.toContain("source.unnamed-injection");
      const noGrammarRows = Array.from(grammarView.querySelectorAll("li")).filter(
        (li) => li.dataset.grammar === "None",
      );
      expect(noGrammarRows.length).toBe(1);
      expect(noGrammarRows[0].textContent).toBe("None");
    }));

  describe("when the query matches a grammar", () =>
    it("marks the matched characters in the rendered row", async () => {
      const view = await getGrammarView(editor);
      await view.setQuery("jav");

      const matched = view.getElement().querySelectorAll("li .character-match");
      expect(matched.length).toBeGreaterThan(0);
      // The row highlights the grammar name it is showing, not the raw query.
      expect(Array.from(matched).every((span) => "JavaScript".includes(span.textContent))).toBe(
        true,
      );
    }));

  describe("when a grammar is selected", () =>
    it("sets the new grammar on the editor", async () => {
      const grammarView = await getGrammarView(editor);
      await grammarView.selectItemById(textGrammar.scopeName);
      await grammarView.confirmSelection();
      expect(editor.getGrammar()).toBe(textGrammar);
    }));

  describe("when auto-detect is selected", () => {
    it("restores the auto-detected grammar on the editor", async () => {
      let grammarView = await getGrammarView(editor);
      await grammarView.selectItemById(textGrammar.scopeName);
      await grammarView.confirmSelection();
      expect(editor.getGrammar()).toBe(textGrammar);
      grammarView = await getGrammarView(editor);
      await grammarView.selectItemById("auto-detect");
      await grammarView.confirmSelection();
      let currentGrammar = editor.getGrammar();
      expect(currentGrammar.scopeName).toBe("source.js");
      expect(currentGrammar.constructor.name).toBe("TreeSitterGrammar");

      grammarView = await getGrammarView(editor);
      expectGrammarSelection(grammarView, "JavaScript", true);
      expect(grammarView.getSelectedItem().id).toBe("auto-detect");
    });
  });

  describe("automatic and manual grammar selection", () => {
    it("marks Auto Detect as active and identifies the effective grammar separately", async () => {
      const grammarView = await getGrammarView(editor);

      expect(lumine.grammars.getAssignedLanguageId(editor.getBuffer())).toBeUndefined();
      expectGrammarSelection(grammarView, "JavaScript", true);
      expect(grammarView.getSelectedItem().id).toBe("auto-detect");
      expect(grammarView.getElement().querySelectorAll("li.selected").length).toBe(1);
    });

    it("distinguishes a manual override from Auto Detect when the grammar does not change", async () => {
      let grammarView = await getGrammarView(editor);
      await grammarView.selectItemById(jsGrammar.scopeName);
      await grammarView.confirmSelection();
      expect(editor.getGrammar()).toBe(jsGrammar);
      expect(lumine.grammars.getAssignedLanguageId(editor.getBuffer())).toBe(jsGrammar.scopeName);

      grammarView = await getGrammarView(editor);
      expectGrammarSelection(grammarView, "JavaScript");
      expect(grammarView.getSelectedItem()).toBe(jsGrammar);
      expect(grammarView.getElement().querySelectorAll("li.selected").length).toBe(1);
      await grammarView.selectItemById("auto-detect");
      await grammarView.confirmSelection();
      expect(editor.getGrammar()).toBe(jsGrammar);
      expect(lumine.grammars.getAssignedLanguageId(editor.getBuffer())).toBeUndefined();

      grammarView = await getGrammarView(editor);
      expectGrammarSelection(grammarView, "JavaScript", true);
      expect(grammarView.getSelectedItem().id).toBe("auto-detect");
    });

    it("clears the previous search before restoring the opening selection", async () => {
      let grammarView = await getGrammarView(editor);
      await grammarView.setQuery("plain");
      await grammarView.selectItemById(textGrammar.scopeName);
      await grammarView.confirmSelection();

      grammarView = await getGrammarView(editor);
      expect(grammarView.getQuery()).toBe("");
      expectGrammarSelection(grammarView, "Plain Text");
      expect(grammarView.getSelectedItem()).toBe(textGrammar);
      await grammarView.selectItemById("auto-detect");
      await grammarView.confirmSelection();

      grammarView = await getGrammarView(editor);
      await grammarView.setQuery("jav");
      grammarView.requestCancel();

      grammarView = await getGrammarView(editor);
      expect(grammarView.getQuery()).toBe("");
      expect(grammarView.getSelectedItem().id).toBe("auto-detect");
    });

    it("marks Auto Detect and Plain Text for an automatically assigned untitled editor", async () => {
      editor = await lumine.workspace.open();
      expect(editor.getGrammar()).toBe(textGrammar);

      const grammarView = await getGrammarView(editor);
      expectGrammarSelection(grammarView, "Plain Text", true);
      expect(grammarView.getSelectedItem().id).toBe("auto-detect");
    });
  });

  describe("when the editor's current grammar is the null grammar", () => {
    it("identifies None as the effective grammar while Auto Detect remains selected", async () => {
      editor.setGrammar(lumine.grammars.nullGrammar);
      const view = await getGrammarView(editor);
      expectGrammarSelection(view, "None", true);
      expect(view.getSelectedItem().id).toBe("auto-detect");
    });

    it("keeps None with Auto Detect above the separator", async () => {
      editor.setGrammar(lumine.grammars.nullGrammar);
      const view = await getGrammarView(editor);
      view.getElement().querySelector("ol.list-group").style.maxHeight = "20px";
      await conditionPromise(() => view.getElement().querySelector(".select-list-separator"));
      const separator = view.getElement().querySelector(".select-list-separator");
      expect(separator.previousElementSibling.textContent).toBe("None");
    });

    it("selects None explicitly and restores the detected language with Auto Detect", async () => {
      let view = await getGrammarView(editor);
      await view.setQuery("none");
      expect(view.getDisplayedItems()).toEqual([lumine.grammars.nullGrammar]);
      await view.confirmSelection();

      expect(editor.getGrammar()).toBe(lumine.grammars.nullGrammar);
      expect(lumine.grammars.getAssignedLanguageId(editor.getBuffer())).toBe(
        lumine.grammars.nullGrammar.scopeName,
      );

      view = await getGrammarView(editor);
      expectGrammarSelection(view, "None");
      expect(view.getSelectedItem()).toBe(lumine.grammars.nullGrammar);
      await view.selectItemById("auto-detect");
      await view.confirmSelection();

      expect(editor.getGrammar()).toBe(jsGrammar);
      expect(lumine.grammars.getAssignedLanguageId(editor.getBuffer())).toBeUndefined();
      view = await getGrammarView(editor);
      expectGrammarSelection(view, "JavaScript", true);
    });
  });

  describe("the current grammar's place in the list", () => {
    it("preserves the natural grammar order without a separator when the list fits", async () => {
      spyOn(lumine.grammars, "getGrammars").and.returnValue([jsGrammar, textGrammar]);
      const view = await getGrammarView(editor);
      const scroller = view.getElement().querySelector("ol.list-group");
      scroller.style.maxHeight = "1000px";
      await view.update({});

      expect(view.getDisplayedItems().map((grammar) => grammar.name)).toEqual([
        "Auto Detect",
        "None",
        "Plain Text",
        "JavaScript",
      ]);
      expect(view.getElement().querySelector(".select-list-separator")).toBeNull();
      expectGrammarSelection(view, "JavaScript", true);
    });

    it("hoists the effective grammar only while the viewport overflows", async () => {
      spyOn(lumine.grammars, "getGrammars").and.returnValue([jsGrammar, textGrammar]);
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
      expect(view.getSelectedItem().id).toBe("auto-detect");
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

      expect(displayedItems[0].name).toBe("Auto Detect");
      expect(displayedItems[1]).toBe(editor.getGrammar());

      const separator = view.getElement().querySelector(".select-list-separator");
      expect(separator.previousElementSibling.dataset.grammar).toBe(editor.getGrammar().name);
      expect(separator.previousElementSibling.classList.contains("auto-selected")).toBe(true);
      expect(separator.previousElementSibling.classList.contains("active")).toBe(false);
    });

    it("drops the rule once a query ranks the rows instead", async () => {
      const view = await getGrammarView(editor);
      await view.setQuery("jav");

      expect(view.getElement().querySelector(".select-list-separator")).toBeNull();
    });
  });

  describe("when editor is untitled", () =>
    it("sets the new grammar on the editor", async () => {
      editor = await lumine.workspace.open();
      expect(editor.getGrammar()).not.toBe(jsGrammar);

      const grammarView = await getGrammarView(editor);
      await grammarView.selectItemById(jsGrammar.scopeName);
      await grammarView.confirmSelection();
      expect(editor.getGrammar()).toBe(jsGrammar);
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
        expect(lumine.workspace.getActiveTextEditor()).toBe(editor);
        const activeGrammarBefore = editor.getGrammar();

        const grammarView = await getGrammarView(embedded);
        await grammarView.selectItemById(textGrammar.scopeName);
        await grammarView.confirmSelection();

        expect(embedded.getGrammar()).toBe(textGrammar);
        expect(editor.getGrammar()).toBe(activeGrammarBefore);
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
      expect(grammarStatus.textContent).toBe("JavaScript");
      expect(getTooltipText(grammarStatus)).toBe(
        "Uses the JavaScript grammar. Click to select a grammar.",
      );
      expect(getTooltipKeyBinding(grammarStatus)).toBe(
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

        expect(lumine.workspace.getActiveTextEditor()).toBeUndefined();
        expect(grammarStatus.textContent).toBe("Plain Text");
        expect(grammarStatus.style.display).toBe("");
      } finally {
        lumine.workspace.getCenter().getActivePane().activateItem(editor);
        await lumine.views.getNextUpdatePromise();
        embedded.destroy();
      }
    });

    it("distinguishes None from Plain Text and describes the absence of a grammar", async () => {
      lumine.grammars.assignGrammar(editor, lumine.grammars.nullGrammar);
      await lumine.views.getNextUpdatePromise();

      expect(grammarStatus.textContent).toBe("None");
      expect(grammarStatus).toBeVisible();
      expect(getTooltipText(grammarStatus)).toBe(
        "No grammar is selected. Click to select a grammar.",
      );

      lumine.grammars.assignGrammar(editor, textGrammar);
      await lumine.views.getNextUpdatePromise();

      expect(grammarStatus.textContent).toBe("Plain Text");
      expect(grammarStatus).toBeVisible();
      expect(getTooltipText(grammarStatus)).toBe(
        "Uses the Plain Text grammar. Click to select a grammar.",
      );
    });

    it("hides the label when the current grammar is null", async () => {
      jasmine.attachToDOM(editor.getElement());
      spyOn(editor, "getGrammar").and.returnValue(null);
      editor.setGrammar(lumine.grammars.nullGrammar);
      await lumine.views.getNextUpdatePromise();
      expect(grammarStatus.offsetHeight).toBe(0);
    });

    describe("when the grammar-selector.showOnRightSideOfStatusBar setting changes", () =>
      it("moves the item to the preferred side of the status bar", () => {
        expect(statusBar.getLeftTiles().map((tile) => tile.getItem())).toContain(grammarStatus);
        expect(statusBar.getRightTiles().map((tile) => tile.getItem())).not.toContain(
          grammarStatus,
        );

        lumine.config.set("grammar-selector.showOnRightSideOfStatusBar", true);

        expect(statusBar.getLeftTiles().map((tile) => tile.getItem())).not.toContain(grammarStatus);
        expect(statusBar.getRightTiles().map((tile) => tile.getItem())).toContain(grammarStatus);

        lumine.config.set("grammar-selector.showOnRightSideOfStatusBar", false);

        expect(statusBar.getLeftTiles().map((tile) => tile.getItem())).toContain(grammarStatus);
        expect(statusBar.getRightTiles().map((tile) => tile.getItem())).not.toContain(
          grammarStatus,
        );
      }));

    describe("when the editor's grammar changes", () =>
      it("displays the new grammar of the editor", async () => {
        editor.setGrammar(lumine.grammars.grammarForScopeName("text.plain"));
        await lumine.views.getNextUpdatePromise();

        expect(grammarStatus.textContent).toBe("Plain Text");
        expect(getTooltipText(grammarStatus)).toBe(
          "Uses the Plain Text grammar. Click to select a grammar.",
        );
      }));

    describe("when clicked", () =>
      it("shows the grammar selector modal", () => {
        const dispatch = spyOn(lumine.commands, "dispatch").and.callThrough();
        grammarStatus.click();
        expect(dispatch).toHaveBeenCalledWith(grammarStatus, "grammar-selector:show");
      }));

    describe("when the package is deactivated", () => {
      it("removes the view", async () => {
        spyOn(grammarTile, "destroy");
        await lumine.packages.deactivatePackage("grammar-selector");
        expect(grammarTile.destroy).toHaveBeenCalled();
      });

      it("cancels a pending label update", async () => {
        const updateSubscription = jasmine.createSpyObj("update subscription", ["dispose"]);
        spyOn(lumine.views, "updateDocument").and.returnValue(updateSubscription);

        editor.setGrammar(lumine.grammars.nullGrammar);
        await lumine.packages.deactivatePackage("grammar-selector");

        expect(updateSubscription.dispose).toHaveBeenCalled();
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
  expect(activeRows.map((row) => row.dataset.grammar)).toEqual([
    isAutoDetect ? "Auto Detect" : grammarName,
  ]);
  expect(automaticRows.map((row) => row.dataset.grammar)).toEqual(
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
