import type { Metadata } from "next";
import { GamesScreen } from "@/components/student/games";

export const metadata: Metadata = { title: "Games" };

export default function Page() {
  return <GamesScreen />;
}
