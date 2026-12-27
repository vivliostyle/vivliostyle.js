import * as adapt_base from "../../../src/vivliostyle/base";
import * as adapt_layoutretryers from "../../../src/vivliostyle/layout-retryers";
import * as adapt_task from "../../../src/vivliostyle/task";
import * as adapt_textpolyfill from "../../../src/vivliostyle/text-polyfill";
import * as adapt_vtree from "../../../src/vivliostyle/vtree";

describe("layout-retryers", function () {
  describe("AbstractLayoutRetryer", function () {
    class NeverAcceptedRetryer
      extends adapt_layoutretryers.AbstractLayoutRetryer
    {
      constructor() {
        super();
        this.layoutCount = 0;
      }

      resolveLayoutMode() {
        return {
          doLayout: () => {
            this.layoutCount++;
            // Lay out asynchronously, as the layout of a column does, so that
            // the retries do not grow the call stack.
            const frame = adapt_task.newFrame("doLayout");
            frame.sleep(0).then(() => frame.finish(null));
            return frame.result();
          },
          accept: () => false,
          postLayout: () => false,
        };
      }

      saveState(nodeContext) {
        this.initialPosition = nodeContext;
      }

      restoreState() {}

      clearNodes() {}
    }

    it("stops retrying a layout that is never accepted (Issue #2405)", function (done) {
      const retryer = new NeverAcceptedRetryer();
      adapt_task.start(() =>
        adapt_task.handle(
          "test",
          (frame) => {
            retryer.layout({}, {}).then(() => {
              fail("The layout must not be accepted");
              frame.finish(null);
              done();
            });
          },
          (frame, err) => {
            expect(err instanceof adapt_base.LayoutLoopError).toBe(true);
            expect(err.message).toBe(
              "Layout loop detected: the layout was retried 1000 times",
            );
            expect(retryer.layoutCount).toBe(1001);
            frame.finish(null);
            done();
          },
        ),
      );
    });
  });

  describe("saveState and restoreState", function () {
    const { AbstractLayoutRetryer } = adapt_layoutretryers;

    // Each formatting context holds a position in the next one.
    function createFormattingContext(state, nested) {
      return {
        state,
        saveState() {
          return this.state;
        },
        restoreState(state) {
          this.state = state;
        },
        getStateChunkPositions: () =>
          nested
            ? [{ primary: { steps: [{ formattingContext: nested }] } }]
            : [],
      };
    }

    it("restores the states of nested formatting contexts (Issue #2906)", function () {
      const inner = createFormattingContext("inner");
      const middle = createFormattingContext("middle", inner);
      const outer = createFormattingContext("outer", middle);
      const nodeContext = { formattingContext: outer, copy: () => nodeContext };
      const column = { breakPositions: [], fragmentLayoutConstraints: [] };
      const retryer = new (class extends AbstractLayoutRetryer {})();

      retryer.saveState(nodeContext, column);
      [inner, middle, outer].forEach((context) => {
        context.state = "used";
        context.getStateChunkPositions = () => [];
      });
      retryer.restoreState(nodeContext, column);

      expect([outer.state, middle.state, inner.state]).toEqual([
        "outer",
        "middle",
        "inner",
      ]);
    });
  });

  describe("clearNodes", function () {
    const { AbstractLayoutRetryer } = adapt_layoutretryers;
    let block, text;

    beforeEach(function () {
      block = document.createElement("p");
      text = document.createTextNode("あい、う、え");
      block.append(text, document.createElement("b"));
      expect(adapt_vtree.trackSplitText(text)).toBe(true);
    });

    function split(node, offset) {
      const point = new adapt_vtree.NodeContext(node, null, 0);
      point.viewNode = node;
      return adapt_textpolyfill
        .splitCheckPoint(point, [offset])
        .map(({ viewNode }) => viewNode);
    }

    function clear() {
      AbstractLayoutRetryer.prototype.clearNodes.call(
        {},
        { viewNode: text, parent: { viewNode: block } },
      );
    }

    it("restores the text split by the text polyfill", function () {
      const [, rest] = split(text, 2);
      split(rest, 1);
      split(text, 1);
      expect(text.data).toBe("あ");

      clear();
      expect(text.data).toBe("あい、う、え");
      expect([...block.childNodes]).toEqual([text]);

      // The text can be split again in the next layout
      split(text, 3);
      clear();
      expect(text.data).toBe("あい、う、え");
    });

    it("tracks the split text until the layout is accepted", function (done) {
      adapt_vtree.untrackSplitText(text);
      let tries = 0;
      class RetryOnceRetryer extends AbstractLayoutRetryer {
        resolveLayoutMode() {
          return {
            doLayout: (nodeContext) => {
              expect(text.data).toBe("あい、う、え");
              expect(adapt_vtree.trackSplitText(text)).toBe(false);
              const [, rest] = split(text, 2);
              split(rest, 1);
              return adapt_task.newResult(nodeContext);
            },
            accept: () => ++tries === 2,
            postLayout: (after, initial, column, accepted) => accepted,
          };
        }
        saveState(nodeContext) {
          this.initialPosition = nodeContext;
        }
        restoreState() {}
      }
      adapt_task.start(() => {
        const position = { viewNode: text, parent: { viewNode: block } };
        return new RetryOnceRetryer()
          .layout(position, {})
          .thenAsync((after) => {
            expect(after).toBe(position);
            expect(tries).toBe(2);
            expect(text.data).toBe("あい");
            // No longer tracked
            adapt_vtree.restoreSplitText(text, block);
            expect(text.data).toBe("あい");
            expect(adapt_vtree.trackSplitText(text)).toBe(true);
            done();
            return adapt_task.newResult(null);
          });
      });
    });

    it("unwraps the text and removes what follows it", function () {
      split(text, 1);
      const outer = document.createElement("viv-ts-open");
      const inner = document.createElement("viv-ts-inner");
      text.before(outer);
      outer.append(inner);
      inner.append(text);

      clear();
      expect(text.data).toBe("あい、う、え");
      expect([...block.childNodes]).toEqual([text]);
    });

    it("does not restore white space trimmed after the split", function () {
      text.data = "あい ";
      adapt_vtree.untransformedText.set(text, "ab ");
      adapt_vtree.caseSources.set(text, ["a", "b", " "]);
      const [, rest] = split(text, 1);
      rest.data = "い";

      clear();
      expect(text.data).toBe("あい");
      expect(adapt_vtree.untransformedText.get(text)).toBe("ab");
      expect(adapt_vtree.caseSources.get(text)).toEqual(["a", "b"]);
    });
  });
});
