"use client";

import { useCallback, useRef, useState } from "react";
import { insert, setIfMissing, useClient, type ArrayOfObjectsInputProps } from "sanity";

const ACCEPT = "image/jpeg,image/png,image/webp,image/gif,image/tiff";

/** "03_The-Sower_1888.jpg" → { title: "The Sower", year: "1888" } (a guess the editor can correct). */
function guessFromFilename(name: string) {
  let base = name.replace(/\.[a-z0-9]+$/i, "").replace(/[_]+/g, " ").trim();
  base = base.replace(/^\d{1,3}[\s.\-]+/, ""); // leading "03 " used for ordering
  const m = base.match(/(?:^|[\s,(\-])(1[89]\d\d)(?:[\s)\-]|$)/);
  const year = m ? m[1] : undefined;
  let title = year ? base.replace(m![0], " ") : base;
  title = title.replace(/\s*[-,]\s*$/, "").replace(/\s{2,}/g, " ").trim();
  return { title: title || undefined, year };
}

/**
 * The "Works" grid of a period, with a drop zone on top that takes many images at once.
 * Files are uploaded one after another (in name order) and appended to the end of the grid.
 */
export function BulkUploadInput(props: ArrayOfObjectsInputProps) {
  const { onChange, readOnly } = props;
  const client = useClient({ apiVersion: "2026-12-01" });
  const fileInput = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; failed: number } | null>(null);

  const upload = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList)
        .filter((f) => f.type.startsWith("image/"))
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      if (!files.length) return;
      onChange(setIfMissing([]));
      let done = 0;
      let failed = 0;
      setProgress({ done, total: files.length, failed });
      for (const file of files) {
        try {
          const asset = await client.assets.upload("image", file, { filename: file.name });
          const { title, year } = guessFromFilename(file.name);
          onChange(
            insert(
              [
                {
                  _type: "artwork",
                  _key: Math.random().toString(36).slice(2, 12),
                  asset: { _type: "reference", _ref: asset._id },
                  ...(title ? { title } : {}),
                  ...(year ? { year } : {}),
                },
              ],
              "after",
              [-1],
            ),
          );
        } catch (e) {
          console.error("Upload failed", file.name, e);
          failed++;
        }
        done++;
        setProgress({ done, total: files.length, failed });
      }
      setTimeout(() => setProgress(null), failed ? 8000 : 2500);
    },
    [client, onChange],
  );

  const busy = progress !== null && progress.done < progress.total;

  return (
    <div>
      <div
        onDragOver={(e) => {
          if (readOnly) return;
          e.preventDefault();
          e.stopPropagation();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          if (readOnly) return;
          e.preventDefault();
          e.stopPropagation();
          setOver(false);
          upload(e.dataTransfer.files);
        }}
        onClick={() => !busy && !readOnly && fileInput.current?.click()}
        style={{
          border: `2px dashed ${over ? "#2276fc" : "#c4c9d4"}`,
          background: over ? "rgba(34,118,252,0.06)" : "transparent",
          borderRadius: 8,
          padding: "22px 16px",
          marginBottom: 16,
          textAlign: "center",
          cursor: readOnly || busy ? "default" : "pointer",
          fontSize: 15,
          lineHeight: 1.5,
        }}
      >
        {progress ? (
          <span>
            Uploading {Math.min(progress.done + (busy ? 1 : 0), progress.total)} of {progress.total}…
            {progress.failed > 0 && ` (${progress.failed} failed, try them again)`}
            {!busy && (progress.failed ? "" : " Done.")}
          </span>
        ) : (
          <span>
            <b>Drop images here</b> (as many as you like) or click to choose them.
            <br />
            <span style={{ opacity: 0.65 }}>
              They are added in file-name order. Title and year are guessed from the file name; click an image to fix
              them.
            </span>
          </span>
        )}
        <input
          ref={fileInput}
          type="file"
          accept={ACCEPT}
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files) upload(e.target.files);
            e.target.value = "";
          }}
        />
      </div>
      {props.renderDefault(props)}
    </div>
  );
}
