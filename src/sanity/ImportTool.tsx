"use client";

import { useState } from "react";
import { useClient } from "sanity";
import seed from "@/content/seed/periods.json";

const btn: React.CSSProperties = {
  padding: "10px 18px",
  fontSize: 15,
  borderRadius: 6,
  border: 0,
  background: "#2276fc",
  color: "white",
  cursor: "pointer",
};

/**
 * Housekeeping tools. They run with the signed-in user's own permissions.
 * - Create the 7 periods from the design (never overwrites existing ones).
 * - Remove the old placeholder "work" documents from the first version of the admin.
 */
export function ImportTool() {
  const client = useClient({ apiVersion: "2026-12-01" });
  const [status, setStatus] = useState<string>("");
  const [busy, setBusy] = useState(false);

  const createPeriods = async () => {
    setBusy(true);
    try {
      let tx = client.transaction();
      for (const p of seed) {
        tx = tx.createIfNotExists({ _id: p.id, _type: "period", number: p.number, title: p.title, years: p.years });
      }
      tx = tx.createIfNotExists({ _id: "settings", _type: "settings" });
      await tx.commit();
      setStatus(`Done: ${seed.length} periods are there.`);
    } catch (e) {
      setStatus(`Something went wrong: ${(e as Error).message}`);
    }
    setBusy(false);
  };

  const removeOldWorks = async () => {
    if (!window.confirm("Remove the old placeholder works (the ones without images, created by the first import)?")) return;
    setBusy(true);
    try {
      const ids = await client.fetch<string[]>(`*[_type == "work"]._id`);
      const periods = await client.fetch<string[]>(`*[_type == "period" && defined(works)]._id`);
      let tx = client.transaction();
      for (const id of periods) tx = tx.patch(id, (p) => p.unset(["works"]));
      for (const id of ids) tx = tx.delete(id);
      await tx.commit();
      setStatus(`Done: removed ${ids.length} old works.`);
    } catch (e) {
      setStatus(`Something went wrong: ${(e as Error).message}`);
    }
    setBusy(false);
  };

  return (
    <div style={{ padding: 32, maxWidth: 600, fontFamily: "inherit", lineHeight: 1.5 }}>
      <h2 style={{ marginBottom: 12 }}>Tools</h2>
      <p style={{ marginBottom: 12 }}>
        <b>Create periods</b> adds the 7 periods (I–VII) with titles and years from the design. Periods that already
        exist are left as they are.
      </p>
      <button onClick={createPeriods} disabled={busy} style={btn}>
        Create periods
      </button>
      <p style={{ margin: "28px 0 12px" }}>
        <b>Remove old placeholder works</b> deletes the separate “work” entries made by the first version of the
        admin. Works now live inside each period, so these are no longer used.
      </p>
      <button onClick={removeOldWorks} disabled={busy} style={{ ...btn, background: "#b3261e" }}>
        Remove old placeholder works
      </button>
      {busy && <p style={{ marginTop: 16 }}>Working…</p>}
      {status && !busy && <p style={{ marginTop: 16 }}>{status}</p>}
    </div>
  );
}
