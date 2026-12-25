import { BookOpen, MapIcon, MessagesSquare, Milestone } from "lucide-react";
import { AuthShell } from "@/components/auth/shell";
import { Brand } from "@/components/brand";
import { WORLD_NAME } from "@/lib/config";

const FEATURES = [
  { icon: BookOpen, text: "A private wiki for your places, peoples, characters and rules" },
  { icon: MapIcon, text: "A map you draw, linked to the pages behind it" },
  { icon: Milestone, text: "A timeline of eras and events" },
  { icon: MessagesSquare, text: "An AI that knows your canon and spots what contradicts it" },
];

export default function WorldAuthLayout({ children }: LayoutProps<"/world-app">) {
  return (
    <AuthShell brand={<Brand name={WORLD_NAME} accent="var(--color-world)" />} headline={["Every", "world", "needs", "a", "keeper."]} features={FEATURES} openSky>
      {children}
    </AuthShell>
  );
}
