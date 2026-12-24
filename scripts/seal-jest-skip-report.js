/* eslint-disable */
// Sealed-build helper: prints the Jest result summary and every skipped test
// with the reason it is skipped, read from `jest --json --outputFile=<file>`.
// Written in ES5 so it also runs on the Node 6 test leg.
"use strict";

var fs = require("fs");
var path = require("path");

var file = process.argv[2] || "jest-results.json";
if (!fs.existsSync(file)) {
  console.log("SEAL SKIP REPORT: no Jest results file at " + file);
  process.exit(0);
}
var results = JSON.parse(fs.readFileSync(file, "utf8"));

function reasonFor(testFile, assertion) {
  var f = testFile.replace(/\\/g, "/");
  var title = assertion.title;
  if (/babel-core\/test\/async\.js$/.test(f)) {
    return "async config/plugin API needs Node >= 8 (upstream nodeGte8 guard skips it on Node 6)";
  }
  if (/babel-standalone\/test\/(babel\.js|preset-stage-1\.test\.js)$/.test(f)) {
    return "babel-standalone smoke tests are skipped upstream under coverage instrumentation (TEST_TYPE=cov)";
  }
  if (/babel-traverse\/test\/traverse\.js$/.test(f)) {
    return "upstream it.skip: known traverse bug (skipped + requeued paths are not revisited)";
  }
  if (/babel-eslint-tests\/test\/integration\/eslint\/verify\.js$/.test(f)) {
    return "upstream it.skip: known babel-eslint scope issues #95/#210 (excluded properties left of spread)";
  }
  return "fixture disabled upstream (dot-prefixed fixture directory => task.disabled => it.skip)";
}

var byReason = {};
var order = [];
results.testResults.forEach(function (suite) {
  var rel = path.relative(process.cwd(), suite.name || suite.testFilePath || "");
  (suite.assertionResults || []).forEach(function (a) {
    if (a.status !== "pending" && a.status !== "skipped" && a.status !== "todo") return;
    var reason = reasonFor(rel, a);
    if (!byReason[reason]) {
      byReason[reason] = [];
      order.push(reason);
    }
    var name = (a.ancestorTitles || []).concat([a.title]).join(" > ");
    byReason[reason].push(rel.replace(/\\/g, "/") + " :: " + name);
  });
});

console.log("");
console.log("==== SEAL SKIP REPORT (" + file + ") ====");
order.forEach(function (reason) {
  console.log(
    "SKIPPED " + byReason[reason].length + " | reason: " + reason + " | tests: " +
      byReason[reason].join("; ")
  );
});
if (order.length === 0) console.log("No skipped tests.");
console.log(
  "JEST SUMMARY: suites " + results.numPassedTestSuites + " passed / " +
    results.numFailedTestSuites + " failed / " + results.numTotalTestSuites +
    " total; tests " + results.numPassedTests + " passed, " +
    results.numFailedTests + " failed, " + results.numPendingTests +
    " skipped, " + results.numTotalTests + " total; success=" + results.success
);
