import * as Css from "../../../src/vivliostyle/css";
import * as Font from "../../../src/vivliostyle/font";
import * as Task from "../../../src/vivliostyle/task";

describe("font", function () {
  describe("DocumentFaces#filterFontValuesRule", function () {
    let faces;

    beforeEach(function () {
      faces = new Font.DocumentFaces(null);
      faces.familyMap = { "a b": "Fnt_1", c: "Fnt_2" };
    });

    it("adds the family names of the view to @font-feature-values", function () {
      expect(
        faces.filterFontValuesRule(
          '@font-feature-values "A B", Other, c { @styleset { c: 1 } }',
        ),
      ).toBe(
        '@font-feature-values Fnt_1, "A B", Other, Fnt_2, c { @styleset { c: 1 } }',
      );
    });

    it("adds the family names of the view to @font-palette-values", function () {
      expect(
        faces.filterFontValuesRule(
          "@font-palette-values --c { base-palette: 1; font-family: C; }",
        ),
      ).toBe(
        "@font-palette-values --c { base-palette: 1; font-family: Fnt_2, C; }",
      );
    });

    it("ignores comments", function () {
      expect(
        faces.filterFontValuesRule(
          '@font-palette-values --c { /* font-family: C; */ font-family: "A B", "/*"; }',
        ),
      ).toBe('@font-palette-values --c {   font-family: Fnt_1, "A B", "/*"; }');
      expect(faces.filterFontValuesRule("@font-feature-values/**/C { }")).toBe(
        "@font-feature-values Fnt_2, C { }",
      );
    });

    it("takes a quoted name directly after the at-keyword", function () {
      expect(faces.filterFontValuesRule('@font-feature-values"A B"{}')).toBe(
        '@font-feature-values Fnt_1,"A B"{}',
      );
    });

    it("keeps rules for other fonts", function () {
      const rule = "@font-palette-values --c { font-family: Other }";
      expect(faces.filterFontValuesRule(rule)).toBe(rule);
    });
  });

  describe("Mapper", function () {
    it("keeps the order of repeated font values rules", function () {
      const head = document.createElement("div");
      const mapper = new Font.Mapper(head, head);
      const faces = new Font.DocumentFaces(null);
      const rules = [0, 1, 0].map(
        (n) =>
          `@font-palette-values --p { font-family: A; base-palette: ${n} }`,
      );
      mapper.addFontValuesRules(rules, faces);
      mapper.addFontValuesRules(rules, faces);
      expect(head.textContent).toBe(rules.join("\n"));
    });

    it("loads a font once for family names that differ in case", function (done) {
      const head = document.createElement("div");
      const mapper = new Font.Mapper(head, head);
      const [face1, face2] = ["Foo", "foo"].map(
        (name) =>
          new Font.Face({
            "font-family": Css.getName(name),
            src: new Css.URL("a.woff"),
          }),
      );
      const faces = new Font.DocumentFaces(null);
      Task.start(() => {
        expect(mapper.loadFont(face1, faces)).toBe(
          mapper.loadFont(face2, faces),
        );
        done();
        return Task.newResult(true);
      });
    });
  });
});
