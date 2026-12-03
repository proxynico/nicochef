import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { onRequestGet } from "../functions/api/catalog";

test("a database-backed site publishes recipes and groups and keeps intake records private", async () => {
  const database = new Database(":memory:");
  try {
    database.exec("CREATE TABLE library_documents(path TEXT PRIMARY KEY, document TEXT NOT NULL)");
    const insert = database.prepare("INSERT INTO library_documents VALUES (?, ?)");
    for (const [path, record] of [
      ["recipes/toast.json", { id: "toast" }],
      ["recipes/beans.json", { id: "beans" }],
      ["recipe-groups.json", [{ id: "supper" }]],
      ["imports/intake.json", { notes: "private draft" }],
      ["source-inventory.json", { pages: [1, 2] }],
    ]) insert.run(path, JSON.stringify(record));
    const binding = { prepare: sql => ({ all: () => ({ results: database.query(sql).all() }) }) };
    const response = await onRequestGet({ env: { CHEF_DB: binding } });
    expect(await response.json()).toEqual({ recipes: [{ id: "beans" }, { id: "toast" }], groups: [{ id: "supper" }] });
    expect((await onRequestGet({ env: {} })).status).toBe(503);
  } finally {
    database.close();
  }
});
