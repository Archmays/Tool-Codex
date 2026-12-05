import { existsSync } from "node:fs";
import { normalizeRemovedToolboxRoute, normalizeRetiredLanguageRoute, resolveAppRoute } from "../src/app-route";

describe("removed toolbox routes", () => {
  it.each(["?play=hanzi-tower-defense", "?game=hanzi-word-adventure", "?world=math-world", "?world=math-world&station=slider", "?playtest=step4"])("returns %s to the toolbox under a nested site path", (query) => {
    const url = new URL(`https://example.com/project/${query}#old`);
    expect(normalizeRemovedToolboxRoute(url)).toBe(true);
    expect(url.pathname + url.search + url.hash).toBe("/project/?world=my-game-world&notice=retired-game");
    expect(resolveAppRoute(url.searchParams).kind).toBe("world");
  });

  it("leaves current routes intact", () => {
    const url = new URL("https://example.com/project/?play=hanzi-stroke-lab");
    expect(normalizeRemovedToolboxRoute(url)).toBe(false);
    expect(resolveAppRoute(url.searchParams).kind).toBe("play");
  });
});

it.each([
  ["math-world", "?world=math-world"],
  ["hanzi-tower-defense", "?play=hanzi-tower-defense"],
  ["hanzi-word-adventure", "?play=hanzi-word-adventure"],
  ["ink-forest", "?world=ink-forest"],
  ["wordlight-island", "?world=wordlight-island"],
])("keeps retired %s out of the runtime and redirects its old URL", (id, query) => {
  expect(existsSync(`games/${id}`)).toBe(false);
  const url = new URL(`https://example.com/project/${query}`);
  expect(normalizeRemovedToolboxRoute(url) || normalizeRetiredLanguageRoute(url)).toBe(true);
  expect(resolveAppRoute(url.searchParams).kind).toBe("world");
});
