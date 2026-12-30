import assert from "node:assert/strict";
import { describe, it } from "node:test";

// il browser, quel poco che serve: la memoria è la stessa per tutte le schede dell'app
const memory = new Map<string, string>();
const storage = {
  getItem: (k: string) => memory.get(k) ?? null,
  setItem: (k: string, v: string) => void memory.set(k, v),
  removeItem: (k: string) => void memory.delete(k),
};
Object.assign(globalThis, { window: globalThis, localStorage: storage, sessionStorage: { ...storage, getItem: () => null, setItem: () => {} } });

const { snapshot, useAppStore } = await import("./store.ts");
const { encodePersist, parsePersist, PERSIST_KEY } = await import("./persist-storage.ts");
const st = () => useAppStore.getState();
const saved = () => parsePersist(memory.get(PERSIST_KEY)!)!;

/** Quello che scrive un'altra scheda: parte dai dati salvati e ne cambia qualcosa, un po' dopo. */
function otherTab(patch: (d: ReturnType<typeof saved>) => object) {
  const d = saved();
  memory.set(PERSIST_KEY, encodePersist({ ...d, ...patch(d), savedAt: Number(d.savedAt) + 5000 }));
}

const absence = { dateFrom: "2026-12-01", dateTo: "2026-12-01", reason: "malattia", notes: "", allDay: true, periodIds: [] } as const;

describe("l'app aperta in due schede", () => {
  it("la modifica fatta nell'altra scheda resta anche dopo una modifica in questa", () => {
    const [a, b, c] = st().teachers;
    st().addAbsence({ ...absence, periodIds: [], teacherId: a!.id });
    const before = st().absences.length;
    otherTab((d) => ({ absences: [...d.absences, { ...absence, id: "a-altra", teacherId: b!.id }] }));

    st().syncFromOtherTab();
    assert.equal(st().absences.length, before + 1);
    st().addAbsence({ ...absence, periodIds: [], teacherId: c!.id });
    assert.ok(saved().absences.some((x) => x.id === "a-altra"));
    assert.equal(saved().absences.length, before + 2);
  });

  it("quello che si toglie nell'altra scheda non torna", () => {
    const gone = st().absences[0]!.id;
    otherTab((d) => ({ absences: d.absences.filter((x) => x.id !== gone) }));
    st().syncFromOtherTab();
    assert.ok(!st().absences.some((x) => x.id === gone));
  });

  it("il giorno aperto resta quello di questa scheda", () => {
    st().setSelectedDate("2026-11-10");
    otherTab(() => ({ selectedDate: "2026-12-24" }));
    st().syncFromOtherTab();
    assert.equal(st().selectedDate, "2026-11-10");
  });

  it("senza niente di più recente non cambia nulla", () => {
    const before = snapshot(st());
    st().syncFromOtherTab();
    assert.deepEqual(snapshot(st()), before);
  });
});

it("un giorno passato aperto apposta resta aperto tornando all'app nello stesso giorno", () => {
  st().snapToToday();
  st().setSelectedDate("2026-01-15");
  st().resumeTodayIfStale();
  assert.equal(st().selectedDate, "2026-01-15");
});
