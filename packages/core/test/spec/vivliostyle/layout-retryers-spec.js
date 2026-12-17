import * as adapt_base from "../../../src/vivliostyle/base";
import * as adapt_layoutretryers from "../../../src/vivliostyle/layout-retryers";
import * as adapt_task from "../../../src/vivliostyle/task";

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
});
