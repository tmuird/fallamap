import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const source = await readFile(new URL("../src/lib/eventTime.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const { zonedInstant, isEventLive, programmePhase, nextProgrammeDailyStart, wallDate } = await import(
  `data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`
);

const TZ = "Europe/Madrid";
const DATES = ["2026-03-14", "2026-03-15", "2026-03-16", "2026-03-17", "2026-03-18", "2026-03-19"];
const at = (iso) => new Date(iso);

test("zonedInstant resolves wall time in the event zone across DST", () => {
  // 19 March 2026 is CET (UTC+1); 1 July is CEST (UTC+2).
  assert.equal(zonedInstant("2026-03-19", "14:00", TZ).toISOString(), "2026-03-19T13:00:00.000Z");
  assert.equal(zonedInstant("2026-07-01", "14:00", TZ).toISOString(), "2026-07-01T12:00:00.000Z");
  assert.equal(zonedInstant("2026-03-14", "23:59", TZ).toISOString(), "2026-03-14T22:59:00.000Z");
});

test("an event is live only inside its own dated window", () => {
  assert.equal(isEventLive(at("2026-03-19T13:30:00Z"), "2026-03-19", "14:00", TZ), true);
  assert.equal(isEventLive(at("2026-03-19T12:59:00Z"), "2026-03-19", "14:00", TZ), false);
  assert.equal(isEventLive(at("2026-03-19T14:00:00Z"), "2026-03-19", "14:00", TZ), false); // 60 min default
  assert.equal(isEventLive(at("2026-03-19T14:00:00Z"), "2026-03-19", "14:00", TZ, 120), true);
  // Same wall time on another day, or another year, is not live (the old hardcoded flag was).
  assert.equal(isEventLive(at("2026-12-18T13:30:00Z"), "2026-03-19", "14:00", TZ), false);
  // A 23:59 start stays live past midnight.
  assert.equal(isEventLive(at("2026-03-14T23:30:00Z"), "2026-03-14", "23:59", TZ), true);
});

test("programmePhase uses the event zone's calendar date", () => {
  assert.deepEqual(programmePhase(at("2026-03-10T12:00:00Z"), DATES, TZ), { phase: "before", daysUntil: 4 });
  assert.deepEqual(programmePhase(at("2026-03-13T22:59:00Z"), DATES, TZ), { phase: "before", daysUntil: 1 });
  // 23:30Z on the 13th is already 00:30 on the 14th in Madrid.
  assert.deepEqual(programmePhase(at("2026-03-13T23:30:00Z"), DATES, TZ), { phase: "during", dayIndex: 0 });
  assert.deepEqual(programmePhase(at("2026-03-19T20:00:00Z"), DATES, TZ), { phase: "during", dayIndex: 5 });
  assert.deepEqual(programmePhase(at("2026-12-18T12:00:00Z"), DATES, TZ), { phase: "after" });
  assert.deepEqual(programmePhase(at("2026-03-15T12:00:00Z"), ["2026-03-14", "2026-03-16"], TZ), {
    phase: "during",
    dayIndex: -1,
  });
  assert.deepEqual(programmePhase(at("2026-03-15T12:00:00Z"), [], TZ), { phase: "after" });
});

test("the daily countdown only targets starts inside the programme", () => {
  const first = DATES[0];
  const last = DATES[DATES.length - 1];
  const next = (iso) => nextProgrammeDailyStart(at(iso), TZ, 14, 0, first, last)?.toISOString() ?? null;
  assert.equal(next("2026-01-01T00:00:00Z"), "2026-03-14T13:00:00.000Z"); // before: the first one
  assert.equal(next("2026-03-16T09:00:00Z"), "2026-03-16T13:00:00.000Z"); // during: today's
  assert.equal(next("2026-03-16T14:00:00Z"), "2026-03-17T13:00:00.000Z"); // past today's: tomorrow's
  assert.equal(next("2026-03-19T14:00:00Z"), null); // last one has gone
  assert.equal(next("2026-12-18T10:00:00Z"), null); // after the festival: nothing to count to
});

test("wallDate reads the calendar date in the zone", () => {
  assert.equal(wallDate(at("2026-03-13T23:30:00Z"), TZ), "2026-03-14");
  assert.equal(wallDate(at("2026-03-13T22:30:00Z"), TZ), "2026-03-13");
});
