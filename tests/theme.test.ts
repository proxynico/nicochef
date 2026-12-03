import { describe, expect, test } from "bun:test";

describe("color theme", () => {
  test("the document is dark-only without a theme bootstrap", async () => {
    const html = await Bun.file(new URL("../index.html", import.meta.url)).text();

    expect(html).toContain('<html lang="en" data-theme="dark">');
    expect(html).not.toContain("localStorage");
    expect(html).not.toContain("prefers-color-scheme");
  });
});
