"use client";

import { useState } from "react";
import { useClient } from "sanity";
import seed from "@/content/seed/periods.json";

/**
 * One-click import of the placeholder periods and works taken from the Figma layout,
 * so the admin starts with the same structure as the design. Runs with the
 * signed-in user's own permissions; safe to run twice (it overwrites the same ids).
 */
const btn: React.CSSProperties = {
  padding: "10px 18px",
  fontSize: 15,
  borderRadius: 6,
  border: 0,
  background: "#2276fc",
  color: "white",
  cursor: "pointer",
};

export function ImportTool() {
  const client = useClient({ apiVersion: "2026-12-01" });
  const [status, setStatus] = useState<string>("");
  const [busy, setBusy] = useState(false);

  const run = async (withWorks: boolean) => {
    setBusy(true);
    try {
      const existing = await client.fetch<number>(`count(*[_type == "period"])`);
      if (withWorks && existing > 0 && !window.confirm("This replaces the list of works in each period with the placeholder works. Continue?")) {
        setBusy(false);
        return;
      }
      let tx = client.transaction();
      let n = 0;
      for (const p of seed) {
        if (withWorks) {
          for (const w of p.works) {
            tx = tx.createIfNotExists({ _id: `work-${w.id}`, _type: "work", title: w.title, year: w.year ?? undefined, aspect: w.aspect });
            n++;
          }
        }
        // keep anything already filled in for the period; only add what is missing
        tx = tx.createIfNotExists({ _id: p.id, _type: "period", number: p.number, title: p.title, years: p.years });
        if (withWorks) {
          tx = tx.patch(p.id, (patch) =>
            patch.setIfMissing({ works: [] }).set({
              works: p.works.map((w) => ({ _type: "reference", _ref: `work-${w.id}`, _key: w.id })),
            }),
          );
        }
      }
      tx = tx.createIfNotExists({ _id: "settings", _type: "settings" });
      setStatus("Importing…");
      await tx.commit();
      setStatus(withWorks ? `Done: ${seed.length} periods and ${n} works.` : `Done: ${seed.length} periods.`);
    } catch (e) {
      setStatus(`Something went wrong: ${(e as Error).message}`);
    }
    setBusy(false);
  };

  return (
    <div style={{ padding: 32, maxWidth: 560, fontFamily: "inherit", lineHeight: 1.5 }}>
      <h2 style={{ marginBottom: 12 }}>Import placeholder content</h2>
      <p style={{ marginBottom: 20 }}>
        <b>Periods only</b> creates the 7 empty periods (I–VII) with their titles and years.
        <br />
        <b>Periods and works</b> also creates the 150 works from the Figma layout, in the right order, so you only
        need to add an image to each.
        <br />
        Periods that already exist are not overwritten.
      </p>
      <div style={{ display: "flex", gap: 12 }}>
        <button onClick={() => run(false)} disabled={busy} style={btn}>
          Periods only
        </button>
        <button onClick={() => run(true)} disabled={busy} style={{ ...btn, background: "#444" }}>
          Periods and works
        </button>
      </div>
      {busy && <p style={{ marginTop: 16 }}>Working…</p>}
      {status && <p style={{ marginTop: 16 }}>{status}</p>}
    </div>
  );
}
