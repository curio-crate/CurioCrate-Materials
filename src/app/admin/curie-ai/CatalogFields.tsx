import { CATALOG_STATUSES } from "@/lib/curie-ai/catalog-admin";

/** The values a catalog form starts with: a stored row, or what was typed before a validation error. */
export type CatalogFormValues = Partial<Record<"kitId" | "kitRef" | "name" | "summary" | "subject" | "course" | "ngssPe" | "topics" | "keywords" | "classPeriods" | "groupSize" | "unitsPerKit" | "prerequisites" | "safetyLevel" | "safetyNotes" | "onlineLabUrl" | "teacherGuideUrl" | "leadTimeDays" | "status", string>>;

const STATUS_LABEL: Record<string, string> = { active: "Active (Curie.AI may recommend it)", draft: "Draft (not recommended yet)", retired: "Retired (never recommended)" };

/** The catalog record's fields, shared by "Add a kit" and the edit page. kit_id is fixed once created. */
export function CatalogFields({ v, platform, fixedKitId }: { v: CatalogFormValues; platform: { id: string; name: string }[]; fixedKitId?: string }) {
  const field = (name: keyof CatalogFormValues, label: string, opts: { hint?: string; type?: string; required?: boolean; wide?: boolean; area?: boolean; placeholder?: string } = {}) => (
    <div className={`field${opts.wide ? " st-span2" : ""}`}>
      <label className="label" htmlFor={`cat-${name}`}>
        {label}
      </label>
      {opts.area ? (
        <textarea id={`cat-${name}`} name={name} className="input" rows={3} defaultValue={v[name] ?? ""} placeholder={opts.placeholder} />
      ) : (
        <input id={`cat-${name}`} name={name} className="input" type={opts.type ?? "text"} min={opts.type === "number" ? 0 : undefined} step={opts.type === "number" ? 1 : undefined} required={opts.required} defaultValue={v[name] ?? ""} placeholder={opts.placeholder} />
      )}
      {opts.hint && <small className="muted">{opts.hint}</small>}
    </div>
  );
  return (
    <div className="st-fields">
      {fixedKitId ? (
        <input type="hidden" name="kitId" value={fixedKitId} />
      ) : (
        <div className="field">
          <label className="label" htmlFor="cat-kitId">
            kit_id
          </label>
          <input id="cat-kitId" name="kitId" className="input mono" required pattern="[A-Za-z]{2,5}-[0-9]{3}" defaultValue={v.kitId ?? ""} placeholder="CHEM-014" />
          <small className="muted">2 to 5 letters, a dash, 3 digits. It can&apos;t be changed later.</small>
        </div>
      )}
      <div className="field">
        <label className="label" htmlFor="cat-kitRef">
          Platform kit (for &quot;the school owns this&quot;)
        </label>
        <select id="cat-kitRef" name="kitRef" className="input" defaultValue={v.kitRef ?? ""}>
          <option value="">Not linked</option>
          {platform.map((k) => (
            <option key={k.id} value={k.id}>
              {k.name}
            </option>
          ))}
        </select>
      </div>
      {field("name", "Name", { required: true, placeholder: "Reaction Rates Kit" })}
      {field("subject", "Subject", { required: true, placeholder: "Chemistry" })}
      {field("course", "Course", { placeholder: "HS Chemistry" })}
      <div className="field">
        <label className="label" htmlFor="cat-status">
          Status
        </label>
        <select id="cat-status" name="status" className="input" defaultValue={v.status || "active"}>
          {CATALOG_STATUSES.map((st) => (
            <option key={st} value={st}>
              {STATUS_LABEL[st]}
            </option>
          ))}
        </select>
      </div>
      {field("summary", "Summary", { wide: true, area: true })}
      {field("ngssPe", "NGSS performance expectations", { hint: "Comma-separated, e.g. HS-PS1-5. The main match key.", placeholder: "HS-PS1-5" })}
      {field("prerequisites", "Prerequisites (kit_ids)", { hint: "Comma-separated kit_ids already in the catalog.", placeholder: "CHEM-006" })}
      {field("topics", "Topics", { wide: true, hint: "Comma-separated.", placeholder: "rate, temperature, catalysts" })}
      {field("keywords", "Keywords", { wide: true, hint: "Comma-separated." })}
      {field("classPeriods", "Class periods", { type: "number", required: true })}
      {field("leadTimeDays", "Lead time (days to arrive)", { type: "number", required: true })}
      {field("groupSize", "Students per group", { type: "number", hint: "Leave empty if not known." })}
      {field("unitsPerKit", "Groups per kit", { type: "number", hint: "Leave empty if not known." })}
      {field("safetyLevel", "Safety level", { placeholder: "Goggles required" })}
      {field("safetyNotes", "Safety notes", { wide: true, area: true, hint: "Shown with every recommendation. The Tutor never goes beyond these." })}
      {field("onlineLabUrl", "Online lab link", { type: "url", wide: true, placeholder: "https://…" })}
      {field("teacherGuideUrl", "Teacher guide link", { type: "url", wide: true, placeholder: "https://…" })}
    </div>
  );
}

/** A stored row as form values. */
export function rowValues(r: { kitId: string; kitRef: string | null; name: string; summary: string; subject: string; course: string; ngssPe: string[]; topics: string[]; keywords: string[]; classPeriods: number; groupSize: number | null; unitsPerKit: number | null; prerequisites: string[]; safetyLevel: string; safetyNotes: string; onlineLabUrl: string | null; teacherGuideUrl: string | null; leadTimeDays: number; status: string }): CatalogFormValues {
  return {
    kitId: r.kitId,
    kitRef: r.kitRef ?? "",
    name: r.name,
    summary: r.summary,
    subject: r.subject,
    course: r.course,
    ngssPe: r.ngssPe.join(", "),
    topics: r.topics.join(", "),
    keywords: r.keywords.join(", "),
    classPeriods: String(r.classPeriods),
    groupSize: r.groupSize == null ? "" : String(r.groupSize),
    unitsPerKit: r.unitsPerKit == null ? "" : String(r.unitsPerKit),
    prerequisites: r.prerequisites.join(", "),
    safetyLevel: r.safetyLevel,
    safetyNotes: r.safetyNotes,
    onlineLabUrl: r.onlineLabUrl ?? "",
    teacherGuideUrl: r.teacherGuideUrl ?? "",
    leadTimeDays: String(r.leadTimeDays),
    status: r.status,
  };
}
