---
name: query-tuning
description: "owner dept-data. Speed up the queries of a screen or API in six points: \"optimiza las queries\", \"los 6 puntos\", \"tarda\"."
---

# Query tuning

> **Precondition.** Tool of `dept-data`. If that department skill is not loaded in this conversation, load it first and use its brief as the input.

## Approach
Measure, change one thing, measure again. All six points are done for each query of the screen, not only for the slowest one, and the user never has to list them again.

## Steps
1. **List** every request of the screen and the queries behind each: endpoint, file, how many run with one row and with fifty. Several screens → the list is all of them, in the order the user gave, and the work goes on to the last without being asked again.
2. **Scan** the backend: `node "<skills-dir>/query-tuning/scripts/scan.mjs"`. It reads code and the Prisma schema, connects to nothing, and names candidates by point.
3. **Measure before:** time of the request cold and warm, number of queries, `EXPLAIN ANALYZE` of each one.
4. **The six points**, each answered for each query, `✔ <what changed>`, `already so` or `does not apply ← <why>`:
   1. **Index and place.** An index for what it filters, joins and sorts by; the query rewritten to its simplest form; no calculation in the database that can be stored, kept in a counter or done once in the service.
   2. **Narrow first.** The most selective filter inside each query, with the user's scope (team, brand, role) and dates; only the columns and rows the view shows, with a limit.
   3. **Sargable.** No function or cast on the filtered column, no leading wildcard; a computed filter gets its own indexed column or an index of that expression.
   4. **Warm.** Pool, prepared statements and the small caches ready at start; the first call after a pause measured apart.
   5. **No query in a loop.** One query with `IN`, a join or a batch; the count is the same with one row and with fifty. The loop may be in the database too: a trigger, a function, a subquery per row.
   6. **EXPLAIN ANALYZE** again: the plan uses the index, and the rows read are close to the rows returned.
5. **Then the shape:** independent queries in parallel; one request per part of the screen only where the parts load or change apart. With a remote database the round trips cost more than the SQL: count both.
6. **Prove it:** the same response as before (a test of its shape and its scope), the count of queries in a test, and the measures after.

## Rules
- `EXPLAIN ANALYZE` runs the query: only in a test database, with a volume like the real one (Docker, a seed), never in production. A write goes inside a transaction that is rolled back.
- An index is a migration: the project's own command, asked first. Name what it costs in writes, and drop one that nothing uses.
- A cache is the last step, never the first: with its key, its scope and what invalidates it.
- Numbers come from a run, never from an estimate. A point that brought nothing is said.

## Output contract
In the user's language, before → after:
```
| Request | Queries (1 row · 50 rows) | Cold | Warm | Rows read / returned |
| Query (file:line) | 1 index | 2 filter | 3 sargable | 4 warm | 5 loop | 6 EXPLAIN |
Screens: <done> of <total> · next: <name>
```

## Learned notes
_Grows with use (waymark `references/learning.md`)._
