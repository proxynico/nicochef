// Only approved recipe records and preparation groups belong in the browser.
export async function onRequestGet({ env }) {
  if (!env.CHEF_DB) return new Response("Library unavailable", { status: 503 });
  const { results } = await env.CHEF_DB.prepare(
    "SELECT path, document FROM library_documents WHERE path GLOB 'recipes/*.json' OR path = 'recipe-groups.json' ORDER BY path"
  ).all();
  const recipes = [];
  let groups = [];
  for (const { path, document } of results) {
    if (path === "recipe-groups.json") groups = JSON.parse(document);
    else recipes.push(JSON.parse(document));
  }
  return Response.json({ recipes, groups }, { headers: { "Cache-Control": "no-store" } });
}
