import { useState, type FormEvent } from "react";
import { Volleyball } from "lucide-react";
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
          <Field label="Email">
            <input
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={inputCls}
            />
          </Field>
          <Field label="Пароль">
            <input
              type="password"
              autoComplete="current-password"
              placeholder="••••••••"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={inputCls}
            />
          </Field>
          {error && (
            <div role="alert" className="rounded-2xl bg-danger-soft px-4 py-3 text-sm text-danger-soft-foreground">
              {error}
            </div>
          )}
          <button
            type="submit"
            disabled={loading}
            className="mt-2 h-[52px] rounded-2xl bg-accent text-base font-semibold text-accent-foreground disabled:opacity-60"
          >
            {loading ? "Входим…" : "Войти"}
          </button>
        </form>
      </div>
    </div>
  );
}

const inputCls =
  "h-12 w-full rounded-2xl bg-surface-secondary px-4 text-base outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-ring/30";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">{label}</span>
      {children}
    </label>
  );
}
