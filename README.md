# Infinite Maze

[Play Infinite Maze](https://infinite-maze.danielfschmidt.com)

Open [index.html](index.html) in a browser. The game runs locally with no dependencies. Only the public site reports anonymous level counts. Each launch and each press of **New maze** starts a fresh random sequence.

Drag the solid dot or use the arrow keys to reach the orange target. At irregular junctions the arrows indicate the keys for each exit. The wheel or the +/− controls zoom the map. Drag away from the player to pan while zoomed in. **Auto-solve** follows a shortest route, then continues through successive generations until paused. The [preview](demo.gif) shows four generations. Its second goal is only 11% of the map diagonal from the start, yet its shortest solution takes 222 moves.

Use the **‹** and **›** buttons beside the generation number to move through unlocked mazes. Browsing pauses Auto-solve. Completed mazes reopen at their original start, and unfinished mazes keep your progress. Solving an earlier maze returns you to the same expansion. Starting a new maze or reloading clears history.

The blue line shows your current route. A faint blue line shows just the previous walk. In **Stats**, turn on **Show all trails in color** to compare older routes without resetting the maze. Select an earlier generation’s color to pause Auto-solve and highlight that walk. Press Escape or click the trail label to clear the highlight.

**Stats** lists each generation in the current run, newest first. Dead ends have one open passage, junctions have at least three, and loops are independent circuits. Start and goal locations count according to their passages.

## How it evolves

- **Geometry.** A growing field of scattered points defines the passages. The walls follow the edges of Voronoi polygons. An unused margin around the frontier lets the field grow without moving old points. The drawing code smooths the walls and pulls their tips back from the route.
- **Structure.** A randomized depth-first walk grows branching paths. Additional openings join places separated by substantial detours, creating loops. The generator scores possible goals by solution length and the depth of false routes that approach the goal.
- **Minimum length.** After the loops and edits are in place, breadth-first search measures the shortest path to every reachable location. Goals require at least `max(76, ceil(4.8 × √number_of_cells))` moves. The generator retries if no layout clears this floor.
- **Goal placement.** A fresh distance preference is drawn on every solve. Goals can land deep in the old maze or in new growth. Recent destinations are excluded, and the previous starting area is penalized to reduce oscillation.
- **Route shape.** The generator independently varies whether the opening should bring you closer or lead away. Most rounds favor broad sweeps across both axes and retreats after getting close to the goal. Other rounds favor more direct progress. A large turn requires reversing by at least a third of the map width or height.
- **Growth.** The old goal becomes the new start. Each generation preserves most open passages, breaks some links, and reconnects the pieces through old and new ground. The selection favors solutions that cross the previous outline several times, reuse the last trail and open former dead ends. These are scoring preferences. Connectivity is checked for every generated layout.
- **History.** In the optional color view, each generation keeps its color. Earlier walks fade with age, run side by side in shared passages and meet at new walls. Browsing back hides later walks. Solving a maze again replaces that generation’s recorded walk.

## Tuning

The generator is in [maze.js](maze.js). Change the contour in `Field.grow`, the frequency of closures and loops in `carve`, and route preferences in `planLeg` and `movement`, the hard floor in `minimumSteps`, and the scoring of false routes in `assess`. [draw.js](draw.js) controls the wall shapes. [play.js](play.js) handles input, automatic movement and transitions.

Run `node test.cjs` to check 24 seeds across six generations each. The test verifies connectivity, loops, route lengths, false branches, wall changes and reuse of old ground. To change the sample, pass the number of seeds and generations as arguments, for example `node test.cjs 3 21` for a longer growth test. The summary classifies nearby goals as less than 25% of the map diagonal and far goals as at least 55%. Opening direction is measured after the first 10% of the solution. A substantial retreat means getting farther from the goal by more than 21% of the diagonal after an earlier approach.

## Session dashboard

[View sessions](https://infinite-maze.danielfschmidt.com/dashboard/). The public dashboard starts counting from deployment. Each load of the game creates a fresh anonymous session. The first maze counts as one level. Expansions (including Auto-solve) and **New maze** each add one. Replaying an unlocked generation, opening Stats, or visiting the dashboard adds nothing.

Only the production game reports counts. A random write key lives in memory for the page lifetime. The database stores its hash, a row number, the first report time rounded to the minute, and the highest total received. No cookies, player accounts, or game paths are needed. Reports are best effort and client-supplied. Blockers or a lost connection can cause missing counts, and the data is unsuitable for a competitive leaderboard.

The dashboard refreshes on focus and every 30 seconds while active on the first page. **Refresh** returns to the newest sessions. GitHub Pages serves the game and dashboard. The Neon Function `mazestats` handles the separate `maze_sessions` table in the existing domain analytics project. For backend changes, run `npm install`, `npm test` and `npm run build` inside `analytics`. Deploy `dist/index.mjs` to the function with the Node 24 runtime. The database URL comes from the function environment. Apply `schema.sql` once on a fresh database. GitHub pushes deploy the static files only.
