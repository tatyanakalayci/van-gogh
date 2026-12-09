import { getSiteContent } from "@/content";
import WorksMode from "@/components/works/WorksMode";

export default async function Home() {
  const content = await getSiteContent();
  return <WorksMode periods={content.periods} portrait={content.portrait} />;
}
