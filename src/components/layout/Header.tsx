import { LogOut, Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";
import { useTheme } from "@/lib/theme";

/** Thin desktop-only top bar: account, theme, sign out. */
export function Header() {
  const { session, signOut } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const email = session?.user?.email ?? "";

  return (
    <header className="hidden h-14 items-center justify-end gap-2 px-6 md:flex">
      {email && <span className="truncate text-sm text-muted">{email}</span>}
      <Button
                variant="ghost"
        size="icon"
        aria-label={theme === "dark" ? "Светлая тема" : "Тёмная тема"}
        onClick={toggleTheme}
      >
        {theme === "dark" ? <Sun className="size-5" /> : <Moon className="size-5" />}
      </Button>
      <Button
                variant="ghost"
        size="icon"
        aria-label="Выйти"
        title="Выйти"
        onClick={() => void signOut()}
      >
        <LogOut className="size-5" />
      </Button>
    </header>
  );
}
