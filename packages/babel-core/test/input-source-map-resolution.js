import * as babel from "../lib/index";
import convertSourceMap from "convert-source-map";
import path from "path";
import fs from "fs";

// @see packages/babel-core/src/transformation/normalize-file.js
const EXTERNAL_SOURCEMAP_REGEX = /^\/\/[@#][ \t]+sourceMappingURL=([^\s'"`]+)[ \t]*$/m;

function dirTreeDisplay(dirPath, indent = "") {
  let result = "";
  const entries = fs.readdirSync(dirPath);
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const entryPath = path.join(dirPath, entry);
    // readdirSync { withFileTypes: true } does not follow symlinks
    const stats = fs.lstatSync(entryPath);
    const isLast = i === entries.length - 1;
    result += indent + (isLast ? "└─ " : "├─ ") + entry + "\n";
    if (stats.isDirectory()) {
      result += dirTreeDisplay(entryPath, indent + (isLast ? "   " : "│  "));
    }
  }
  return result;
}

function getInputSourceMapURL(inputFilePath) {
  const inputCode = fs.readFileSync(inputFilePath, "utf8");
  const match = inputCode.match(EXTERNAL_SOURCEMAP_REGEX);
  return match ? match[1] : null;
}

function verifyInputFileSourceMapExistence(inputFilePath) {
  const sourceMapURL = getInputSourceMapURL(inputFilePath);
  const sourceMapPath = path.resolve(path.dirname(inputFilePath), sourceMapURL);
  const sourceMap = convertSourceMap
    .fromJSON(fs.readFileSync(sourceMapPath, "utf8"))
    .toObject();
  expect(sourceMap.sourcesContent).toHaveLength(1);
  expect(sourceMap.sourcesContent[0]).toContain("const enum Msg");
}

function expectInputSourceMapIsApplied(result) {
  expect(result.map.sourcesContent).toHaveLength(1);
  expect(result.map.sourcesContent[0]).toContain("const enum Msg");
  expect(result.map.sourcesContent[0]).toContain("This map should be loaded");
}

function expectInputSourceMapIsPresentButNotApplied(result, inputFilePath) {
  expect(result.map.sourcesContent).toHaveLength(1);
  expect(result.map.sourcesContent[0]).not.toContain("const enum Msg");
  verifyInputFileSourceMapExistence(inputFilePath);
}

describe("input source map resolution", function () {
  const base = path.join(__dirname, "fixtures/input-source-map-resolution");

  let cwd;

  beforeEach(function () {
    cwd = process.cwd();
    process.chdir(base);
  });

  afterEach(function () {
    process.chdir(cwd);
  });

  it("should resolve input source map downward relative to the input file", function () {
    const cwd = path.join(base, "relative-down");
    process.chdir(cwd);

    const inputFilePath = path.join(cwd, "input.js");

    expect(dirTreeDisplay(cwd)).toBe(
      "├─ babel.config.input.js.json\n" +
        "├─ input.js\n" +
        "└─ input.js.map\n",
    );

    expect(getInputSourceMapURL(inputFilePath)).toBe("input.js.map");

    const result = babel.transformFileSync(inputFilePath, {
      babelrc: false,
      configFile: path.join(cwd, "./babel.config.input.js.json"),
      inputSourceMap: true,
      sourceMap: true,
    });

    expectInputSourceMapIsApplied(result);
  });

  it("should resolve input source map downward across package.json boundaries", function () {
    const cwd = path.join(base, "relative-down-into-node-modules");
    process.chdir(cwd);

    const inputFilePath = path.join(cwd, "input.js");

    expect(dirTreeDisplay(cwd)).toBe(
      "├─ babel.config.input.js.json\n" +
        "├─ input.js\n" +
        "└─ node_modules\n" +
        "   └─ corp-source-maps\n" +
        "      ├─ input.js.map\n" +
        "      └─ package.json\n",
    );
    expect(getInputSourceMapURL(inputFilePath)).toBe(
      "node_modules/corp-source-maps/input.js.map",
    );

    const result = babel.transformFileSync(inputFilePath, {
      babelrc: false,
      configFile: path.join(cwd, "./babel.config.input.js.json"),
      inputSourceMap: true,
      sourceMap: true,
    });

    expectInputSourceMapIsApplied(result);
  });

  it("should resolve input source map upward within the root boundary", function () {
    const cwd = path.join(base, "relative-up-within-root");
    process.chdir(cwd);

    const inputFilePath = path.join(cwd, "root", "sub", "input.js");

    expect(dirTreeDisplay(cwd)).toBe(
      "├─ babel.config.input.js.json\n" +
        "└─ root\n" +
        "   ├─ input.js.map\n" +
        "   └─ sub\n" +
        "      └─ input.js\n",
    );

    expect(getInputSourceMapURL(inputFilePath)).toBe("../input.js.map");

    const result = babel.transformFileSync(inputFilePath, {
      babelrc: false,
      root: path.join(cwd, "root"),
      configFile: path.join(cwd, "./babel.config.input.js.json"),
      inputSourceMap: true,
      sourceMap: true,
    });

    expectInputSourceMapIsApplied(result);
  });

  it("should resolve input source map upward within the package.json boundary", function () {
    const cwd = path.join(base, "relative-up-within-node-modules");
    process.chdir(cwd);

    const inputFilePath = path.join(
      cwd,
      "node_modules",
      "corp-lib",
      "sub",
      "input.js",
    );

    expect(dirTreeDisplay(cwd)).toBe(
      "├─ babel.config.input.js.json\n" +
        "└─ node_modules\n" +
        "   └─ corp-lib\n" +
        "      ├─ input.js.map\n" +
        "      ├─ package.json\n" +
        "      └─ sub\n" +
        "         └─ input.js\n",
    );

    expect(getInputSourceMapURL(inputFilePath)).toBe("../input.js.map");

    const result = babel.transformFileSync(inputFilePath, {
      babelrc: false,
      configFile: path.join(cwd, "./babel.config.input.js.json"),
      inputSourceMap: true,
      sourceMap: true,
    });

    expectInputSourceMapIsApplied(result);
  });

  it("should not resolve input source map upward across the package.json boundary", function () {
    const cwd = path.join(base, "invalid-relative-up-across-node-modules");
    process.chdir(cwd);

    const inputFilePath = path.join(
      cwd,
      "node_modules",
      "corp-lib",
      "input.js",
    );

    expect(dirTreeDisplay(cwd)).toBe(
      "├─ babel.config.input.js.json\n" +
        "├─ input.js.map\n" +
        "└─ node_modules\n" +
        "   └─ corp-lib\n" +
        "      ├─ input.js\n" +
        "      └─ package.json\n",
    );

    expect(getInputSourceMapURL(inputFilePath)).toBe("../../input.js.map");

    const result = babel.transformFileSync(inputFilePath, {
      babelrc: false,
      configFile: path.join(cwd, "./babel.config.input.js.json"),
      inputSourceMap: true,
      sourceMap: true,
    });

    expectInputSourceMapIsPresentButNotApplied(result, inputFilePath);
  });

  it("should not resolve input source map upward across the root boundary", function () {
    const cwd = path.join(base, "invalid-relative-up-across-root");
    process.chdir(cwd);

    const inputFilePath = path.join(process.cwd(), "root", "sub", "input.js");

    expect(dirTreeDisplay(cwd)).toBe(
      "├─ babel.config.input.js.json\n" +
        "├─ input.js.map\n" +
        "└─ root\n" +
        "   └─ sub\n" +
        "      └─ input.js\n",
    );

    expect(getInputSourceMapURL(inputFilePath)).toBe("../../input.js.map");

    const result = babel.transformFileSync(inputFilePath, {
      babelrc: false,
      root: path.join(cwd, "root"),
      configFile: path.join(cwd, "./babel.config.input.js.json"),
      inputSourceMap: true,
      sourceMap: true,
    });

    expectInputSourceMapIsPresentButNotApplied(result, inputFilePath);
  });

  it("should not resolve input source map upward across the root boundary and within the package.json boundary", function () {
    const cwd = path.join(
      base,
      "invalid-relative-up-across-root-within-node-modules",
    );
    process.chdir(cwd);

    const inputFilePath = path.join(
      cwd,
      "node_modules",
      "corp-app",
      "root",
      "sub",
      "input.js",
    );

    expect(dirTreeDisplay(cwd)).toBe(
      "├─ babel.config.input.js.json\n" +
        "└─ node_modules\n" +
        "   └─ corp-app\n" +
        "      ├─ input.js.map\n" +
        "      ├─ package.json\n" +
        "      └─ root\n" +
        "         └─ sub\n" +
        "            └─ input.js\n",
    );

    expect(getInputSourceMapURL(inputFilePath)).toBe("../../input.js.map");

    const result = babel.transformFileSync(inputFilePath, {
      babelrc: false,
      root: path.join(cwd, "node_modules", "corp-app", "root"),
      configFile: path.join(cwd, "./babel.config.input.js.json"),
      inputSourceMap: true,
      sourceMap: true,
    });

    expectInputSourceMapIsPresentButNotApplied(result, inputFilePath);
  });

  it("should not resolve input source map upward across the package.json boundary and within the root boundary", function () {
    const cwd = path.join(
      base,
      "invalid-relative-up-across-node-modules-within-root",
    );
    process.chdir(cwd);

    const inputFilePath = path.join(
      cwd,
      "root",
      "sub",
      "node_modules",
      "corp-lib",
      "input.js",
    );

    expect(dirTreeDisplay(cwd)).toBe(
      "├─ babel.config.input.js.json\n" +
        "└─ root\n" +
        "   └─ sub\n" +
        "      ├─ input.js.map\n" +
        "      └─ node_modules\n" +
        "         └─ corp-lib\n" +
        "            ├─ input.js\n" +
        "            └─ package.json\n",
    );

    expect(getInputSourceMapURL(inputFilePath)).toBe("../../input.js.map");

    const result = babel.transformFileSync(inputFilePath, {
      babelrc: false,
      root: path.join(cwd, "root"),
      configFile: path.join(cwd, "./babel.config.input.js.json"),
      inputSourceMap: true,
      sourceMap: true,
    });

    expectInputSourceMapIsPresentButNotApplied(result, inputFilePath);
  });

  it("should not resolve input source map across the package.json boundary using url not starting with ../", function () {
    const cwd = path.join(
      base,
      "invalid-relative-up-across-node-modules-url-not-start-with-double-dot",
    );
    process.chdir(cwd);

    const inputFilePath = path.join(
      cwd,
      "node_modules",
      "corp-lib",
      "input.js",
    );

    expect(dirTreeDisplay(cwd)).toBe(
      "├─ babel.config.input.js.json\n" +
        "├─ input.js.map\n" +
        "└─ node_modules\n" +
        "   └─ corp-lib\n" +
        "      ├─ input.js\n" +
        "      ├─ package.json\n" +
        "      └─ sub\n" +
        "         └─ mod.js\n",
    );

    expect(getInputSourceMapURL(inputFilePath)).toBe(
      "sub/../../../input.js.map",
    );

    const result = babel.transformFileSync(inputFilePath, {
      babelrc: false,
      configFile: path.join(cwd, "./babel.config.input.js.json"),
      inputSourceMap: true,
      sourceMap: true,
    });

    expectInputSourceMapIsPresentButNotApplied(result, inputFilePath);
  });
});
