import { Brand } from "./Brand";
import { NavLinks } from "./NavLinks";

export function Sidebar() {
  return (
    <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col gap-6 border-r border-border bg-background px-4 py-5 md:flex">
      <Brand className="px-2" />
      <NavLinks />
    </aside>
  );
}
