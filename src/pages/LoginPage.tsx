import { useState, type FormEvent } from "react";
import { Volleyball } from "lucide-react";
import { AppInput, Banner, Button } from "@/components/ui";
import { useAuth } from "@/lib/auth";

export default function LoginPage() {
  const { signIn } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await signIn(email, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось войти");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-sm">
        <span className="flex size-14 items-center justify-center rounded-full bg-accent text-accent-foreground">
          <Volleyball className="size-7" />
        </span>
        <h1 className="mt-5 text-[28px] font-bold leading-tight tracking-tight">Волейбол</h1>
        <p className="mt-1 text-[15px] text-muted">Войдите, чтобы управлять играми</p>

        <form className="mt-8 flex flex-col gap-4" onSubmit={handleSubmit}>
          <AppInput
            label="Email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={setEmail}
            isRequired
          />
          <AppInput
            label="Пароль"
            type="password"
            autoComplete="current-password"
            placeholder="••••••••"
            value={password}
            onChange={setPassword}
            isRequired
          />
          {error && <Banner tone="danger">{error}</Banner>}
          <Button type="submit" size="lg" className="mt-2" loading={loading}>
            {loading ? "Входим…" : "Войти"}
          </Button>
        </form>
      </div>
    </div>
  );
}
