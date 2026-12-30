import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import {
  absencesByReason,
  autoAssignPlan,
  coverageNeeds,
  eccedenteLines,
  isCovered,
  loadByTeacher,
  overlappingAbsences,
  rankSubstitutes,
} from "./coverage.ts";
import { dailySheetText } from "./export.ts";
import { buildSeed } from "./seed.ts";
import { snapshot, useAppStore } from "./store.ts";
import type { Absence, TimetableSlot } from "./types.ts";

const st = () => useAppStore.getState();
const now = () => snapshot(st());

// un martedì, con i docenti di esempio
const DATE = "2026-12-01";
const seed = buildSeed();
const lessons = (id: string) => seed.slots.filter((s) => s.day === 2 && s.teacherId === id);
const cattedra = seed.teachers.filter((t) => t.role === "cattedra");
/** chi manca: almeno tre ore quel giorno */
const away = cattedra.find((t) => lessons(t.id).length >= 3)!;
const hours = lessons(away.id);
/** chi copre: libero nelle sue ore */
const helper = cattedra.find(
  (t) => t.id !== away.id && !lessons(t.id).some((s) => s.periodId === hours[0]!.periodId || s.periodId === hours[2]!.periodId),
)!;

function absence(teacherId: string, patch: Partial<Absence> = {}): Omit<Absence, "id"> {
  return { teacherId, dateFrom: DATE, dateTo: DATE, reason: "malattia", notes: "", allDay: true, periodIds: [], ...patch };
}

function cover(slot: TimetableSlot, substituteId: string) {
  st().saveSubstitution({
    date: DATE,
    periodId: slot.periodId,
    classId: slot.classId,
    absentTeacherId: slot.teacherId,
    substituteId,
    type: "disposizione",
    activity: "",
    notes: "",
    subject: slot.subject,
  });
}

beforeEach(() => {
  st().resetDemo();
  useAppStore.setState({ absences: [], substitutions: [] });
});

describe("due assenze dello stesso docente", () => {
  it("eliminandone una restano le coperture dell'altra, nello stesso giorno", () => {
    const first = st().addAbsence(absence(away.id, { allDay: false, periodIds: [hours[0]!.periodId], reason: "permesso_breve" }));
    st().addAbsence(absence(away.id, { allDay: false, periodIds: [hours[2]!.periodId], reason: "permesso_breve" }));
    cover(hours[0]!, helper.id);
    cover(hours[2]!, helper.id);

    const removed = st().removeAbsence(first)!;
    const left = coverageNeeds(now(), DATE);
    assert.equal(left.length, 1);
    assert.equal(left[0]!.slot.id, hours[2]!.id);
    assert.ok(isCovered(left[0]!), "l'altra ora resta coperta");

    st().restoreAbsence(removed);
    assert.equal(coverageNeeds(now(), DATE).filter(isCovered).length, 2, "«Annulla» rimette tutto com'era");
  });

  it("segnata due volte: le ore si coprono e i giorni si contano una volta sola", () => {
    st().addAbsence(absence(away.id));
    st().addAbsence(absence(away.id));
    assert.equal(coverageNeeds(now(), DATE).length, hours.length);
    const row = absencesByReason(now(), DATE, DATE).find((r) => r.teacherId === away.id)!;
    assert.equal(row.byReason.malattia, 1);
    assert.equal(row.total, 1);
  });

  it("i giorni in comune di due periodi contano una volta, gli altri tutti", () => {
    // da martedì 1 a giovedì 3 e da giovedì 3 a venerdì 4: quattro giorni
    st().addAbsence(absence(away.id, { dateTo: "2026-12-03" }));
    st().addAbsence(absence(away.id, { dateFrom: "2026-12-03", dateTo: "2026-12-04" }));
    const row = absencesByReason(now(), "2026-12-01", "2026-12-31").find((r) => r.teacherId === away.id)!;
    assert.equal(row.byReason.malattia, 4);
  });

  it("due permessi brevi nello stesso giorno sommano le ore", () => {
    st().addAbsence(absence(away.id, { allDay: false, periodIds: [hours[0]!.periodId], reason: "permesso_breve" }));
    const one = absencesByReason(now(), DATE, DATE).find((r) => r.teacherId === away.id)!.minutes.permesso_breve;
    st().addAbsence(absence(away.id, { allDay: false, periodIds: [hours[2]!.periodId], reason: "permesso_breve" }));
    const two = absencesByReason(now(), DATE, DATE).find((r) => r.teacherId === away.id)!.minutes.permesso_breve;
    assert.ok(one > 0 && two > one);
  });

  it("avvisa solo se giorni e ore si sovrappongono davvero", () => {
    const id = st().addAbsence(absence(away.id, { allDay: false, periodIds: ["p1"] }));
    const draft = { teacherId: away.id, dateFrom: DATE, dateTo: DATE, allDay: false, periodIds: ["p1", "p2"] };
    assert.equal(overlappingAbsences(now(), draft).length, 1);
    assert.equal(overlappingAbsences(now(), { ...draft, allDay: true, periodIds: [] }).length, 1);
    assert.equal(overlappingAbsences(now(), { ...draft, periodIds: ["p3"] }).length, 0, "altre ore");
    assert.equal(overlappingAbsences(now(), { ...draft, periodIds: [] }).length, 0, "ore non ancora scelte");
    assert.equal(overlappingAbsences(now(), { ...draft, dateFrom: "2026-12-02", dateTo: "2026-12-02" }).length, 0, "altro giorno");
    assert.equal(overlappingAbsences(now(), { ...draft, teacherId: helper.id }).length, 0, "altro docente");
    assert.equal(overlappingAbsences(now(), draft, id).length, 0, "non con se stessa, mentre si modifica");
  });
});

describe("il sostituto risulta assente", () => {
  const theHour = () => coverageNeeds(now(), DATE).find((n) => n.slot.id === hours[0]!.id)!;

  it("l'ora torna da coprire, anche nel foglio del giorno, e si sa chi doveva coprirla", () => {
    st().addAbsence(absence(away.id));
    cover(hours[0]!, helper.id);
    assert.ok(isCovered(theHour()));

    st().addAbsence(absence(helper.id));
    const need = theHour();
    assert.equal(isCovered(need), false);
    assert.equal(need.lapsed?.substituteId, helper.id);
    const sheet = dailySheetText(now(), DATE, coverageNeeds(now(), DATE));
    assert.ok(!sheet.includes(`copre ${helper.lastName}`));
  });

  it("se è assente in altre ore la copertura vale", () => {
    st().addAbsence(absence(away.id));
    cover(hours[0]!, helper.id);
    st().addAbsence(absence(helper.id, { allDay: false, periodIds: [hours[2]!.periodId] }));
    assert.ok(isCovered(theHour()));
  });

  it("tolta la sua assenza la copertura torna valida", () => {
    st().addAbsence(absence(away.id));
    cover(hours[0]!, helper.id);
    const id = st().addAbsence(absence(helper.id));
    st().removeAbsence(id);
    assert.ok(isCovered(theHour()));
    assert.equal(theHour().lapsed, undefined);
  });

  it("nel report quell'ora non conta come fatta da lui, le altre sì", () => {
    st().addAbsence(absence(away.id));
    for (const h of [hours[0]!, hours[2]!]) cover(h, helper.id);
    useAppStore.setState({ substitutions: st().substitutions.map((s) => ({ ...s, type: "eccedente" as const })) });
    const done = () => loadByTeacher(now(), DATE, DATE).find((r) => r.teacherId === helper.id)!.total;
    assert.equal(done(), 2);
    st().addAbsence(absence(helper.id, { allDay: false, periodIds: [hours[0]!.periodId] }));
    assert.equal(done(), 1);
    assert.equal(eccedenteLines(now(), DATE, DATE).length, 1);
  });

  it("il nuovo sostituto prende il posto del vecchio, senza doppioni", () => {
    st().addAbsence(absence(away.id));
    cover(hours[0]!, helper.id);
    st().addAbsence(absence(helper.id));
    const plan = autoAssignPlan(now(), DATE);
    assert.ok(!plan.some((s) => s.substituteId === helper.id), "l'assegnazione automatica non lo ripropone");
    const other = cattedra.find((t) => t.id !== away.id && t.id !== helper.id)!;
    cover(hours[0]!, other.id);
    assert.equal(theHour().substitution?.substituteId, other.id);
    const same = st().substitutions.filter((s) => s.periodId === hours[0]!.periodId && s.absentTeacherId === away.id);
    assert.equal(same.length, 1);
  });

  it("tra i sostituti compare come assente, non come già impegnato", () => {
    const second = cattedra.find((t) => t.id !== away.id && t.id !== helper.id && lessons(t.id).some((s) => s.periodId === hours[0]!.periodId))!;
    st().addAbsence(absence(away.id));
    cover(hours[0]!, helper.id);
    st().addAbsence(absence(helper.id));
    st().addAbsence(absence(second.id));
    const need = coverageNeeds(now(), DATE).find((n) => n.absence.teacherId === second.id && n.slot.periodId === hours[0]!.periodId)!;
    const row = rankSubstitutes(now(), need).find((r) => r.teacher.id === helper.id)!;
    assert.equal(row.bucket, "non-in-sede");
    assert.equal(row.reasons[0], "Assente");
  });
});

it("«1 ora questo mese», «2 ore questo mese»", () => {
  st().addAbsence(absence(away.id));
  cover(hours[0]!, helper.id);
  const reasons = () =>
    rankSubstitutes(now(), coverageNeeds(now(), DATE).find((n) => n.slot.id === hours[1]!.id)!).find((r) => r.teacher.id === helper.id)!.reasons;
  assert.ok(reasons().includes("1 ora questo mese"));
  cover(hours[2]!, helper.id);
  assert.ok(reasons().includes("2 ore questo mese"));
});
