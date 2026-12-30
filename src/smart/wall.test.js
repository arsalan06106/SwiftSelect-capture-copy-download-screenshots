import test from "node:test";
import assert from "node:assert/strict";
import { placesFor } from "./wall.js";

const some = (...ids) => ids.map((id) => ({ id, tall: 1 }));

test("what is laid stays in its column when more is found, one goes, or one is taller than thought", () => {
  const first = placesFor(some("a", "b", "c", "d"), 2);
  assert.deepEqual([...first.values()], [0, 1, 0, 1]);
  const more = placesFor([{ id: "new", tall: 1 }, { id: "a", tall: 1.5 }, ...some("b", "c", "d", "e")], 2, first);
  for (const id of ["a", "b", "c", "d"]) assert.equal(more.get(id), first.get(id));
  const less = placesFor(some("b", "c", "d"), 2, more);
  for (const id of ["b", "c", "d"]) assert.equal(less.get(id), first.get(id));
});

test("a wall that has become lopsided is laid anew", () => {
  const had = new Map(some("a", "b", "c", "d", "e").map(({ id }) => [id, 0]));
  assert.ok([...placesFor(some("a", "b", "c", "d", "e"), 2, had).values()].includes(1));
});
