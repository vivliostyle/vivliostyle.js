/**
 * Copyright 2016 Daishinsha Inc.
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
 */
// goog.provide("vivliostyle.test.util.mock.plugin");

import * as vivliostyle_plugin from "../../../../src/vivliostyle/plugin";

/**
 * Remove the hooks registered in a test after it, so that they do not affect
 * other tests.
 */
export const setup = function () {
  const hookNames = Object.values(vivliostyle_plugin.HOOKS);
  let originalHooks;
  beforeEach(function () {
    originalHooks = hookNames.map((name) =>
      Array.from(vivliostyle_plugin.getHooksForName(name)),
    );
  });
  afterEach(function () {
    hookNames.forEach((name, i) => {
      // `getHooksForName()` returns the array of the registered hooks itself
      const hooks = vivliostyle_plugin.getHooksForName(name);
      hooks.splice(0, hooks.length, ...originalHooks[i]);
    });
  });
};
