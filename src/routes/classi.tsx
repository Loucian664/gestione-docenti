import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { PageHeader } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { DialogActions } from "@/components/dialog-actions";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { NativeSelect } from "@/components/ui/native-select";
import { useAppStore, snapshot } from "@/lib/store";
import { missingTeachers } from "@/lib/build-timetable";
import { TN_NOTE } from "@/components/missing-teachers";
import type { SchoolClass, Tempo } from "@/lib/types";
import { Plus } from "lucide-react";
import { countOf } from "@/lib/utils";
import { toast } from "sonner";

export const Route = createFileRoute("/classi")({ component: ClassiPage });

function tempoLabel(tempo: Tempo): string {
  return tempo === "TN" ? "Tempo normale" : "Tempo prolungato";
}

function ClassiPage() {
  const store = useAppStore();
  const data = snapshot(store);
  const [editing, setEditing] = useState<SchoolClass | null | "new">(null);
  const grouped = [1, 2, 3] as const;
  const missing = missingTeachers(data);
  // alunni: in tutto, per tempo scuola e per anno; le classi senza numero si dicono a parte
  const pupils = (list: SchoolClass[]) => list.reduce((n, c) => n + (c.students ?? 0), 0);
  const total = pupils(data.classes);
  const tn = pupils(data.classes.filter((c) => c.tempo === "TN"));
  const tp = total - tn;
  const noCount = data.classes
    .filter((c) => !c.students)
    .map((c) => c.name)
    .sort((a, b) => a.localeCompare(b, "it"));
  const listText = (names: string[]) =>
    names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}`;

  function saveTempo(c: SchoolClass, tempo: Tempo) {
    if (c.tempo === tempo) return;
    store.updateClass(c.id, { tempo });
    toast.success(`${c.name}: ${tempoLabel(tempo)}`);
  }

  return (
    <div>
      <PageHeader
        title="Classi"
        description="Classi del plesso e tempo scuola (normale o prolungato). Il tempo scelto dalla tendina viene salvato subito."
        actions={
          <Button onClick={() => setEditing("new")}>
            <Plus />
            Nuova classe
          </Button>
        }
      />
      {data.classes.length > 0 && (
        <p className="mb-4 text-sm text-muted-foreground">
          {total > 0 && (
            <>
              Totale: <span className="font-medium text-foreground">{countOf(total, "alunno", "alunni")}</span> in{" "}
              {countOf(data.classes.length, "classe", "classi")}
              {tn > 0 && tp > 0 ? ` · ${tn} a tempo normale, ${tp} a tempo prolungato` : ""}.
            </>
          )}
          {noCount.length > 0 && ` ${total > 0 ? "Manca" : "Manca ancora"} il numero di alunni di ${listText(noCount)}.`}
        </p>
      )}
      <div className="grid gap-4 md:grid-cols-3">
        {grouped.map((grade) => {
          const items = data.classes.filter((c) => c.grade === grade).sort((a, b) => a.section.localeCompare(b.section));
          const sum = pupils(items);
          return (
            <section key={grade} className="paper-panel rounded-xl p-4">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="font-display text-xl">{grade}ª</h2>
                {sum > 0 && (
                  <span className="text-[13px] text-muted-foreground">{countOf(sum, "alunno", "alunni")}</span>
                )}
              </div>
              <ul className="mt-3 flex flex-col gap-1.5">
                {items.map((c) => {
                  const without = missing.filter((m) => m.classId === c.id && !m.tn);
                  const extra = missing.filter((m) => m.classId === c.id && m.tn);
                  return (
                  <li key={c.id} className="flex items-center gap-2 rounded-md px-1 hover:bg-muted">
                    <button
                      type="button"
                      onClick={() => setEditing(c)}
                      className="flex min-h-12 min-w-0 flex-1 flex-col justify-center text-left"
                    >
                      <span>
                        <span className="font-medium">{c.name}</span>
                        {c.students ? (
                          <span className="ml-2 text-[13px] text-muted-foreground">{c.students} alunni</span>
                        ) : null}
                      </span>
                      {without.length > 0 && (
                        <span className="text-[12px] leading-snug text-warning">
                          Senza docente: {without.map((m) => `${m.subject} ${m.hours} h`).join(", ")}
                        </span>
                      )}
                      {extra.length > 0 && (
                        <span className="text-[12px] leading-snug text-warning" title={TN_NOTE}>
                          {extra.map((m) => `${m.subject} ${m.hours} h`).join(", ")} in una classe a tempo normale
                        </span>
                      )}
                    </button>
                    {/* larga quanto la scelta più lunga: «Tempo prolungato» si legge anche sul telefono */}
                    <NativeSelect
                      value={c.tempo}
                      aria-label={`Tempo ${c.name}`}
                      className="h-10 w-auto shrink-0"
                      onChange={(e) => saveTempo(c, e.target.value as Tempo)}
                    >
                      <option value="TN">Tempo normale</option>
                      <option value="TP">Tempo prolungato</option>
                    </NativeSelect>
                  </li>
                  );
                })}
                {items.length === 0 && <p className="px-3 text-sm text-muted-foreground">Nessuna sezione presente.</p>}
              </ul>
            </section>
          );
        })}
      </div>
      {editing && (
        <ClassDialog
          key={editing === "new" ? "new" : editing.id}
          value={editing}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function ClassDialog({ value, onClose }: { value: SchoolClass | "new"; onClose: () => void }) {
  const store = useAppStore();
  const isNew = value === "new";
  const current = isNew || !value ? null : value;
  const [grade, setGrade] = useState<1 | 2 | 3>(current?.grade ?? 1);
  const [section, setSection] = useState(
    // la prima lettera libera di quell'anno: la 1ª A di solito c'è già
    () => current?.section ?? [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].find((x) => !store.classes.some((c) => c.name === `1ª ${x}`)) ?? "A",
  );
  const [students, setStudents] = useState(String(current?.students ?? 22));
  const [tempo, setTempo] = useState<Tempo>(current?.tempo ?? "TN");
  const [askDelete, setAskDelete] = useState(false);
  const lessonsLost = current ? store.slots.filter((s) => s.classId === current.id).length : 0;
  const cattedreLost = current ? (store.cattedre ?? []).filter((x) => x.classId === current.id).length : 0;
  const lostText = [
    lessonsLost > 0 && `${lessonsLost} ${lessonsLost === 1 ? "lezione" : "lezioni"} dell’orario`,
    cattedreLost > 0 && `${cattedreLost} ${cattedreLost === 1 ? "cattedra" : "cattedre"}`,
  ]
    .filter(Boolean)
    .join(" e ");
  const lostSentence = lostText ? `Si tolgono anche ${lostText}.` : "La classe non ha lezioni né cattedre.";

  // due classi con lo stesso nome non si distinguono più in orario e nelle sostituzioni
  const name = `${grade}ª ${section.trim().toUpperCase()}`;
  const problem = !section.trim()
    ? "Scrivi la sezione."
    : store.classes.some((c) => c.id !== current?.id && c.name === name)
      ? `La ${name} c’è già: scegli un’altra sezione.`
      : "";

  function save() {
    if (problem) return;
    const payload = {
      name,
      grade,
      section: section.trim().toUpperCase(),
      students: Number(students) || 0,
      tempo,
    };
    if (isNew) store.addClass(payload);
    else if (current) store.updateClass(current.id, payload);
    toast.success("Classe salvata");
    onClose();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{isNew ? "Nuova classe" : "Modifica classe"}</DialogTitle>
        </DialogHeader>
        {askDelete && current ? (
          <div className="flex flex-col gap-3">
            <p className="text-sm">
              Eliminare la classe <strong>{current.name}</strong>?
            </p>
            <p className="text-sm text-muted-foreground">
              {lostSentence} Non si può annullare. Per conservarne una copia, prima esporta il backup in Impostazioni.
            </p>
            <DialogActions
              className="pt-2"
              primary={
                <Button
                  variant="destructive"
                  onClick={() => {
                    store.removeClass(current.id);
                    toast.message("Classe eliminata");
                    onClose();
                  }}
                >
                  Sì, elimina
                </Button>
              }
            >
              <Button variant="outline" onClick={() => setAskDelete(false)}>
                Annulla
              </Button>
            </DialogActions>
          </div>
        ) : (
        <div className="grid min-w-0 gap-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="flex min-w-0 flex-col gap-1.5">
              <Label htmlFor="class-grade">Anno</Label>
              <NativeSelect id="class-grade" value={String(grade)} onChange={(e) => setGrade(Number(e.target.value) as 1 | 2 | 3)}>
                <option value="1">1ª</option>
                <option value="2">2ª</option>
                <option value="3">3ª</option>
              </NativeSelect>
            </div>
            <div className="flex min-w-0 flex-col gap-1.5">
              <Label htmlFor="class-section">Sezione</Label>
              <Input id="class-section" value={section} onChange={(e) => setSection(e.target.value)} maxLength={2} />
            </div>
          </div>
          {problem && (
            <p role="status" className="-mt-1 text-[12px] text-warning">
              {problem}
            </p>
          )}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="class-students">Alunni</Label>
            <Input id="class-students" type="number" min={0} value={students} onChange={(e) => setStudents(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="class-tempo">Tempo</Label>
            <NativeSelect
              id="class-tempo"
              value={tempo}
              onChange={(e) => {
                const next = e.target.value as Tempo;
                setTempo(next);
                if (current) {
                  store.updateClass(current.id, { tempo: next });
                  toast.success(`${current.name}: ${tempoLabel(next)}`);
                }
              }}
            >
              <option value="TN">Tempo normale</option>
              <option value="TP">Tempo prolungato</option>
            </NativeSelect>
          </div>
          <DialogActions className="pt-2" primary={<Button onClick={save} disabled={Boolean(problem)}>Salva</Button>}>
            {!isNew && current && (
              <Button variant="outline" onClick={() => setAskDelete(true)}>
                Elimina
              </Button>
            )}
          </DialogActions>
        </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
