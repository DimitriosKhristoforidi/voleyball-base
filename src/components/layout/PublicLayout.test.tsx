// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { Suspense, lazy } from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

const auth = vi.hoisted(() => ({ value: { session: null as unknown, loading: false } }));
vi.mock("@/lib/auth", () => ({ useAuth: () => auth.value }));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/pages/PublicGamesPage", () => ({ default: () => <h1>Страница игр</h1> }));
vi.mock("@/pages/LoginPage", () => ({ default: () => <h1>Страница входа</h1> }));
vi.mock("@/pages/RateGamePage", () => ({ default: () => <h1>Страница оценки</h1> }));

import { PublicLayout } from "./PublicLayout";
import { App } from "@/app/App";

afterEach(() => {
  cleanup();
  auth.value = { session: null, loading: false };
});

function inLayout(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<PublicLayout />}>
          <Route path="/g" element={<p>игры</p>} />
          <Route path="/games/:id/view" element={<p>игра</p>} />
          <Route path="/stats" element={<p>стат</p>} />
          <Route path="/me" element={<p>я</p>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

function app(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Suspense fallback={null}>
        <App />
      </Suspense>
    </MemoryRouter>,
  );
}

/** Bottom tabs (phone) and the same tabs in the header (computer). */
const navs = () => {
  const [top, bottom] = screen.getAllByRole("navigation", { name: "Разделы" });
  return { top, bottom };
};

describe("PublicLayout", () => {
  it("shows the three tabs; «Игры» is active on a game page", () => {
    inLayout("/games/g1/view");
    const { bottom } = navs();
    expect(within(bottom).getByRole("link", { name: "Игры" }).getAttribute("aria-current")).toBe("page");
    expect(within(bottom).getByRole("link", { name: "Статистика" }).getAttribute("aria-current")).toBeNull();
    expect(within(bottom).getByRole("link", { name: "Я" })).toBeTruthy();
  });

  it("on a computer the tabs sit in the header and the bottom bar hides", () => {
    inLayout("/stats");
    const { top, bottom } = navs();
    expect(top.closest("header")).toBeTruthy();
    expect(top.className).toContain("md:flex");
    expect(top.className).toContain("hidden");
    expect(bottom.className).toContain("md:hidden");
    expect(within(top).getByRole("link", { name: "Статистика" }).getAttribute("aria-current")).toBe("page");
    expect(within(top).getAllByRole("link").map((a) => a.textContent)).toEqual(["Игры", "Статистика", "Я"]);
  });

  it("links to sign-in without a session, to the admin with one", () => {
    inLayout("/g");
    expect(screen.getByRole("link", { name: "Вход" }).getAttribute("href")).toBe("/login");
    cleanup();
    auth.value = { session: { user: { id: "u1" } }, loading: false };
    inLayout("/g");
    expect(screen.getByRole("link", { name: "Админка" }).getAttribute("href")).toBe("/");
    expect(screen.queryByRole("link", { name: "Вход" })).toBeNull();
  });
});

describe("PublicLayout while sign-in is checked", () => {
  it("shows neither «Вход» nor «Админка» yet", () => {
    auth.value = { session: null, loading: true };
    inLayout("/g");
    expect(screen.queryByRole("link", { name: "Вход" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Админка" })).toBeNull();
  });
});

describe("PublicLayout while a page loads", () => {
  it("keeps the header and tabs on screen", () => {
    const Never = lazy(() => new Promise<never>(() => {}));
    render(
      <MemoryRouter initialEntries={["/g"]}>
        <Suspense fallback={<p>корневая загрузка</p>}>
          <Routes>
            <Route element={<PublicLayout />}>
              <Route path="/g" element={<Never />} />
            </Route>
          </Routes>
        </Suspense>
      </MemoryRouter>,
    );
    expect(screen.queryByText("корневая загрузка")).toBeNull();
    expect(within(navs().bottom).getByRole("link", { name: "Игры" })).toBeTruthy();
    expect(screen.getByText("Волейбол")).toBeTruthy();
  });
});

describe("App routes", () => {
  it("without a session / opens the games tab", async () => {
    app("/");
    expect(await screen.findByText("Страница игр")).toBeTruthy();
  });

  it("without a session admin pages still go to sign-in", async () => {
    app("/players");
    expect(await screen.findByText("Страница входа")).toBeTruthy();
  });

  it("the rating page opens without tabs", async () => {
    app("/games/g1/rate");
    expect(await screen.findByText("Страница оценки")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Статистика" })).toBeNull();
  });
});
