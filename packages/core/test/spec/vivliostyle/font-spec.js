import * as Font from "../../../src/vivliostyle/font";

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
        '@font-feature-values Fnt_1, "A B", Other,Fnt_2,  c { @styleset { c: 1 } }',
      );
    });

    it("adds the family names of the view to @font-palette-values", function () {
      expect(
        faces.filterFontValuesRule(
          "@font-palette-values --c { base-palette: 1; font-family: C; }",
        ),
      ).toBe(
        "@font-palette-values --c { base-palette: 1; font-family:Fnt_2,  C; }",
      );
    });

    it("keeps rules for other fonts", function () {
      const rule = "@font-palette-values --c { font-family: Other }";
      expect(faces.filterFontValuesRule(rule)).toBe(rule);
    });
  });
});
