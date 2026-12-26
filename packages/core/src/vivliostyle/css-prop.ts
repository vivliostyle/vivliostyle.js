/**
 * Copyright 2013 Google, Inc.
 * Copyright 2015 Daishinsha Inc.
 * Copyright 2019 Vivliostyle Foundation
 *
 * Vivliostyle.js is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * Vivliostyle.js is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU Affero General Public License for more details.
 *
 * You should have received a copy of the GNU Affero General Public License
 * along with Vivliostyle.js.  If not, see <http://www.gnu.org/licenses/>.
 *
 * @fileoverview CssProp - Support utilities to extract information
 * from various (parsed) CSS values.
 */
import * as Base from "./base";
import * as Css from "./css";
import * as Exprs from "./exprs";
import * as GeometryUtil from "./geometry-util";
import * as Logging from "./logging";

//---------------------- value parsers ----------------------------------
export class SetVisitor extends Css.Visitor {
  propSet: { [key: string]: boolean } = {};

  constructor() {
    super();
  }

  override visitIdent(ident: Css.Ident): Css.Val {
    this.propSet[ident.name] = true;
    return ident;
  }

  override visitSpaceList(list: Css.SpaceList): Css.Val | null {
    this.visitValues(list.values);
    return list;
  }
}

export function toSet(val: Css.Val): { [key: string]: boolean } {
  if (val) {
    const visitor = new SetVisitor();
    try {
      val.visit(visitor);
      return visitor.propSet;
    } catch (err) {
      Logging.logger.warn(err, "toSet:");
    }
  }
  return {};
}

export class IntVisitor extends Css.Visitor {
  constructor(public value: number) {
    super();
  }

  override visitInt(num: Css.Int): Css.Val {
    this.value = num.num;
    return num;
  }
}

export function toInt(val: Css.Val, def: number): number {
  if (val) {
    const visitor = new IntVisitor(def);
    try {
      val.visit(visitor);
      return visitor.value;
    } catch (err) {
      Logging.logger.warn(err, "toInt: ");
    }
  }
  return def;
}

export class ShapeVisitor extends Css.Visitor {
  collect: boolean = false;
  coords: Css.Numeric[] = [];
  name: string | null = null;
  /** Arguments that are separated by spaces, as in CSS Shapes, not by commas */
  terms: Css.Val[] | null = null;

  constructor() {
    super();
  }

  override visitNumeric(numeric: Css.Numeric): Css.Val | null {
    if (this.collect) {
      this.coords.push(numeric);
    }
    return null;
  }

  override visitNum(num: Css.Num): Css.Val | null {
    if (this.collect && num.num == 0) {
      this.coords.push(new Css.Numeric(0, "px"));
    }
    return null;
  }

  override visitSpaceList(list: Css.SpaceList): Css.Val | null {
    this.visitValues(list.values);
    return null;
  }

  override visitFunc(func: Css.Func): Css.Val | null {
    if (
      /^(circle|ellipse|inset)$/i.test(func.name) &&
      func.values.length <= 1
    ) {
      this.name = func.name.toLowerCase();
      const arg = func.values[0];
      this.terms = arg instanceof Css.SpaceList ? arg.values : arg ? [arg] : [];
    } else if (!this.collect) {
      this.collect = true;
      this.visitValues(func.values);
      this.collect = false;
      this.name = func.name.toLowerCase();
    }
    return null;
  }

  getShape(
    x: number,
    y: number,
    width: number,
    height: number,
    context: Exprs.Context | null,
  ): GeometryUtil.Shape | null {
    if (this.terms) {
      return this.getStandardShape(x, y, width, height, context);
    }
    if (this.coords.length > 0) {
      const numbers: number[] = [];
      this.coords.forEach((coord, i) => {
        if (coord.unit == "%") {
          let ref = i % 2 == 0 ? width : height;
          if (i == 3 && this.name == "circle") {
            ref = Math.sqrt((width * width + height * height) / 2);
          }
          numbers.push((coord.num * ref) / 100);
        } else {
          numbers.push(coord.num * context.queryUnitSize(coord.unit, false));
        }
      });
      switch (this.name) {
        case "polygon":
          if (numbers.length % 2 == 0) {
            const points: GeometryUtil.Point[] = [];
            for (let k = 0; k < numbers.length; k += 2) {
              points.push(
                new GeometryUtil.Point(x + numbers[k], y + numbers[k + 1]),
              );
            }
            return new GeometryUtil.Shape(points);
          }
          break;
        case "rectangle":
          if (numbers.length == 4) {
            return GeometryUtil.shapeForRect(
              x + numbers[0],
              y + numbers[1],
              x + numbers[0] + numbers[2],
              y + numbers[1] + numbers[3],
            );
          }
          break;
        case "ellipse":
          if (numbers.length == 4) {
            return GeometryUtil.shapeForEllipse(
              x + numbers[0],
              y + numbers[1],
              numbers[2],
              numbers[3],
            );
          }
          break;
        case "circle":
          if (numbers.length == 3) {
            return GeometryUtil.shapeForEllipse(
              x + numbers[0],
              y + numbers[1],
              numbers[2],
              numbers[2],
            );
          }
          break;
      }
    }
    return null;
  }

  /** `circle()`, `ellipse()` and `inset()` of CSS Shapes (Issue #1425) */
  private getStandardShape(
    x: number,
    y: number,
    width: number,
    height: number,
    context: Exprs.Context | null,
  ): GeometryUtil.Shape | null {
    const isKeyword = (val: Css.Val | undefined, pattern: RegExp): boolean =>
      val instanceof Css.Ident && pattern.test(val.name);
    const toPx = (val: Css.Val, ref: number): number =>
      val instanceof Css.Numeric
        ? val.num *
          (val.unit === "%"
            ? ref / 100
            : context.queryUnitSize(val.unit, false))
        : val instanceof Css.Num && val.num === 0
          ? 0
          : NaN;
    const index = this.terms.findIndex((val) =>
      isKeyword(val, /^(at|round)$/i),
    );
    const values = index < 0 ? this.terms : this.terms.slice(0, index);

    if (this.name === "inset") {
      // The corners are not rounded.
      const [top, right = top, bottom = top, left = right] = values;
      const x1 = toPx(left, width);
      const y1 = toPx(top, height);
      const x2 = Math.max(x1, width - toPx(right, width));
      const y2 = Math.max(y1, height - toPx(bottom, height));
      return isNaN(x1 + y1 + x2 + y2)
        ? null
        : GeometryUtil.shapeForRect(x + x1, y + y1, x + x2, y + y2);
    }

    let position = index < 0 ? [] : this.terms.slice(index + 1);
    if (position.length > 2) {
      return null; // offsets from other edges are not supported
    }
    if (
      isKeyword(position[0], /^(top|bottom)$/i) ||
      isKeyword(position[1], /^(left|right)$/i)
    ) {
      position = [position[1], position[0]];
    }
    const [cx, cy] = [width, height].map((size, i) =>
      !position[i] || isKeyword(position[i], /^center$/i)
        ? size / 2
        : isKeyword(position[i], /^(left|top)$/i)
          ? 0
          : isKeyword(position[i], /^(right|bottom)$/i)
            ? size
            : toPx(position[i], size),
    );
    const isCircle = this.name === "circle";
    const [rx, ry] = [
      [Math.abs(cx), Math.abs(width - cx)],
      [Math.abs(cy), Math.abs(height - cy)],
    ].map((distances, i, all) => {
      const radius = values[isCircle ? 0 : i];
      const sides = isCircle ? all.flat() : distances;
      return !radius || isKeyword(radius, /^closest-side$/i)
        ? Math.min(...sides)
        : isKeyword(radius, /^farthest-side$/i)
          ? Math.max(...sides)
          : Math.max(
              0,
              toPx(
                radius,
                isCircle
                  ? Math.sqrt((width * width + height * height) / 2)
                  : [width, height][i],
              ),
            );
    });
    if (isNaN(cx + cy + rx + ry)) {
      return null;
    }
    // A shape has no effect outside the box.
    const shape = GeometryUtil.clipShape(
      GeometryUtil.shapeForEllipse(x + cx, y + cy, rx, ry),
      new GeometryUtil.Rect(x, y, x + width, y + height),
    );
    // `null` means that the shape is not supported.
    return shape.points.length > 0
      ? shape
      : GeometryUtil.shapeForRect(x, y, x, y);
  }
}

export function toShape(
  val: Css.Val | null,
  x: number,
  y: number,
  width: number,
  height: number,
  context: Exprs.Context | null,
): GeometryUtil.Shape | null {
  if (val && !Css.isDefaultingValue(val)) {
    const visitor = new ShapeVisitor();
    try {
      val.visit(visitor);
      const shape = visitor.getShape(x, y, width, height, context);
      if (shape) {
        return shape;
      }
    } catch (err) {
      Logging.logger.warn(err, "toShape:");
    }
  }
  return GeometryUtil.shapeForRect(x, y, x + width, y + height);
}

export class CountersVisitor extends Css.Visitor {
  counters: { [key: string]: number } = Object.create(null);
  name: string | null = null;
  /** The value that the number of the current name is added to */
  base: number = 0;

  constructor(public readonly assign: boolean) {
    super();
  }

  override visitIdent(ident: Css.Ident): Css.Val {
    this.name = ident.toString();
    this.base = this.assign ? 0 : (this.counters[this.name] ?? 0);
    this.counters[this.name] = this.base + (this.assign ? 0 : 1);
    return ident;
  }

  // Also called for Css.Int. A calc() results in Css.Num, and is rounded to the
  // nearest integer, and clamped as it can be infinite.
  override visitNum(num: Css.Num): Css.Val {
    if (this.name) {
      const value = Math.min(Math.max(num.num, -0x80000000), 0x7fffffff);
      this.counters[this.name] = this.base + Math.round(value);
    }
    return num;
  }

  override visitFunc(func: Css.Func): Css.Val {
    if (func.name.toLowerCase() === "reversed") {
      // The name in `reversed(name)`, taken as a normal counter
      this.visitValues(func.values);
    } else if (this.name) {
      // A calc() that does not result in a number, e.g. `calc(0 / 0)`, is 0
      this.counters[this.name] = this.base;
    }
    return func;
  }

  override visitSpaceList(list: Css.SpaceList): Css.Val | null {
    this.visitValues(list.values);
    return list;
  }
}

/**
 * Convert the value of a counter property to a map from the counter names to
 * the numbers.
 * @param options.assign True for `counter-reset` and `counter-set`: the number
 *     is 0 if omitted, and the last one of a repeated name is taken. Otherwise,
 *     for `counter-increment`, it is 1 if omitted, and those of a repeated name
 *     are added.
 */
export function toCounters(
  val: Css.Val,
  options?: { assign?: boolean },
): { [key: string]: number } {
  const visitor = new CountersVisitor(options?.assign ?? false);
  try {
    val.visit(visitor);
  } catch (err) {
    Logging.logger.warn(err, "toCounters:");
  }
  return visitor.counters;
}

export class UrlTransformVisitor extends Css.FilterVisitor {
  constructor(
    public baseUrl: string,
    public transformer: Base.DocumentURLTransformer,
  ) {
    super();
  }

  override visitURL(url: Css.URL): Css.Val {
    return new Css.URL(
      Base.resolveWptResourceURL(
        // Without a fragment it is a file, e.g. an image, even if the file is
        // also a document of the publication
        url.url.includes("#")
          ? this.transformer.transformHref(url.url, this.baseUrl)
          : url.url,
      ),
    );
  }
}
