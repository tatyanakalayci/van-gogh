// Standalone preview bundle (used only for sharing quick previews, not by the real site).
import { createRoot } from "react-dom/client";
import WorksMode from "@/components/works/WorksMode";
import periods from "@/content/seed/periods.json";
import type { Period } from "@/content/types";

createRoot(document.getElementById("root")!).render(<WorksMode periods={periods as Period[]} />);
