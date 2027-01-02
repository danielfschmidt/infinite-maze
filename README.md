# Infinite Maze

## 3D Walk

Choose **3D Walk** in the footer or press **V** to enter the maze at your current location. **M**, **Esc**, or a tap on the round plan returns you to the map. You can switch during automatic play, which slows to walking pace in 3D. For a local game, open [multiplayer/index.html](multiplayer/index.html) in a WebGL 2 browser. Add `#walk` to the URL to start in 3D.

Hold **↑** to walk forward or **↓** to back up. Use **←** and **→** to turn in place or steer while moving. **W** moves forward, **S** backs up, and **A** and **D** sidestep. You can also use the touch stick to move and drag or press **Q** and **E** to turn. The round map turns with you. An orange arrow at the edge points toward a distant goal, even through walls. When the goal fits on the map, a bullseye shows its location. Press **H** or use the expand button to hide or restore the header and footer.

Press **F** or tap the eye to look down. In multiplayer, you always appear blue on both maps. Your current route is blue and each completed solution adds gold wear to the passages it uses. The wear grows wider and stronger at 1, 3, 8, 16 and 32 solutions. Turning off **Show shared solutions** in Stats hides the gold on the ground and round map while preserving your own trail. The full map keeps its continuous trails and tap-to-return controls.

In multiplayer, 3D Walk uses robot vision. Open `multiplayer/?robot=1#walk` for a temporary example at a fork with one prior solution. It never reads or writes your local save. **Run explorer** starts Auto-explore. Projected routes and the scanning sweep only appear during Auto-explore. Pausing or taking control clears them and keeps the wall texture and worn ground. At forks, **Scores** breaks down each choice using distance, successful routes, randomness and the penalty for a blocked branch. The solid blue line shows the selected route. Dashed lines show alternatives. The small map shows explored passages and the current lookahead. Use **H** for the normal header and footer.

For comparison, `solo.html?garden=1#walk` opens the garden prototype with a north-up map and compass.

Run `node test/walk.cjs` to check collisions, passage traversal, goal changes and restored routes.

## Level completion

The shared game and local playtest replay your walk, trace a shortest route, then show how many finishers used each passage on this level. Select a stage to see it again. Earlier solutions contribute known routes only. Efficiency is the shortest distance at completion divided by steps walked, rounded to a percentage. Instant returns are excluded. Ties share a rank. The Full walk leaderboard includes only runs with recorded distance. Final route includes all finishers and compares the saved route after removing loops and detours. Online play reconstructs the shortest path at each finish before later shortcuts open.

**Copy text** copies the read-only post with the player’s finish order for that level and one link to a public replay at `/journey/?id=…`. The snapshot includes the route, shortest path, maze and heatmap at sharing time. Visitors can watch without joining or choose **Explore on your own**. GitHub Pages uses a shared 1200 × 630 social preview. Local links work only on the machine running the temporary server until it restarts. **Continue** reveals the expansion and returns 3D players to their walk. Automatic play continues after 15 seconds unless you choose **Stay here**, select a replay stage or share.

## Shared multiplayer

Drag your dot toward the orange goal. Pinch to zoom and move both fingers together to pan. While zoomed in, you can also pan by dragging away from your dot. Click or tap your trail to return to a spot you visited this level. The arrow keys still work and reveal direction hints when you use them.

Use the **Auto-explore** compass to try paths, follow shared clues and backtrack without knowing the solution. It continues across levels. Press **Pause**, touch the maze or use an arrow key to take over. Auto-solve is only available in the local playtest and solo game.

[Play Infinite Maze](https://infinite-maze.danielfschmidt.com/). Choose a public nickname to enter at Level 1. Your browser stores a random key that lets you resume as that player. Keep this browser’s site data. There is no name-only login or account recovery. Others can see your name, level, recent movements and completed routes. Only you can see your unfinished trail and backtrack along it.

Everyone follows the same goals. The first player through a level expands the world for everyone. The ladder is read-only. Open the game in two browser profiles to try this out. A player fades from the ladder and disappears from the map after about 20 seconds without a check-in. Their level and discoveries stay on the ladder.

Other players’ dots follow their actual moves between updates. The server keeps a rolling buffer of up to eight accepted batches per player. Only moves from the last two seconds are available for animation. Trail jumps stay instant, and the game resynchronizes directly to the latest position after a longer gap.

The server accepts only adjacent steps and returns along your own explored passages. The first accepted completion at each level determines the next maze. All clients replay the ordered solutions to reproduce the geometry and gold. Moves are batched and retried, with a sequence number to prevent double counting. Unsent moves can be lost if you close the tab offline. The server validates the route but does not distinguish a human from a scripted player.

For a disposable local server, run `npm install` and `npm run dev` in `analytics` and visit http://127.0.0.1:4180/. It uses in-memory Postgres and clears when the process stops. Run `npm run test:play` there to check permissions, retries and simultaneous finishes. For a fresh deployment, apply `play.sql`, `solutions.sql`, `motion.sql`, `journeys.sql` and `replays.sql` once in that order, run `npm run build:play`, and deploy `dist/play/index.mjs` to the Node 24 Neon Function `mazeplay`. Keep the seed and generator compatible with recorded solutions. GitHub Pages serves the frontend separately.

## Local multiplayer playtest

Visit [/test/](https://infinite-maze.danielfschmidt.com/test/) or open [multiplayer/index.html](multiplayer/index.html) in one browser window. Start as Player A, then open the **Player A** menu and choose **Enter as new player** to join as B, C and so on. Switch views from that menu or click any player on the **Ladder**. Your larger dot and trail match your selected player. The orange marker shows only your next goal.

Everyone starts with the small Level 1 maze at the original entrance and seeks the same numbered goals in order. Level 3 means you have solved Goals 1 and 2 and are seeking Goal 3. Solving each goal reveals the next area for you. The world level is the highest level anyone has unlocked. The ladder records who first reached each goal.

The first player to solve the newest level grows the shared maze. New passages connect the outer area to earlier territory. Every existing passage stays open. Later routes favour a return through older areas, including the original maze. Players can see each other where their territories overlap. All movement stays within each player's unlocked territory.

Each world expansion also tries to open one interior passage, usually in newer territory. Green rings under **Stats** mark those openings. A candidate opening is rejected if it would reduce any affected level's shortest route below 75% of its original length or below the generator's usual minimum. If a level began below that minimum, its shortest route cannot shrink further. The generator may use a shorter route when the permanent interior limits the available distances. Stats show the layout when each level first appeared.

Try the **Auto-explore** compass for A, then switch to B and follow A’s progress. Explorers remember where they have been this level. They pause at forks, look a few steps ahead, favour promising unvisited passages and retrace failed branches. Their decisions include some randomness. When **Show shared solutions** is on in **Stats**, explorers favour passages that helped players reach a goal. Turn it off to compare how explorers behave without those clues.

**Auto-solve** follows a shortest route. You can switch between modes at any time. Both continue when you switch players. Pause by pressing the same button again or take control with the arrow keys or a drag. The arrow beside Auto-solve lets you stop the selected player at the next goal or pause everyone.

**Click or tap your trail** to return instantly to a spot you’ve visited this level. A small ring previews the landing spot when you hover. Both your solid route and faint branches work. Dragging still steers the dot or pans the zoomed map.

**Personal exploration** stays in your colour. The solid line connects your starting point to your current position. Passages you backtrack through or leave behind in a loop stay faint until you reach the goal. Switching players or reloading preserves each player’s private marks. Returning to a faint branch reconnects your route along passages you already walked. Gold alone and previous levels’ trails never unlock a jump.

**Shared solutions** appear in gold once a player reaches a goal. The game removes detours and loops from the route they actually walked, preserving longer valid solutions. Manual play, Auto-explore and Auto-solve all contribute. Each passage gets one mark per solution that uses it, in either direction. The gold darkens and widens as the count doubles, up to 32 solutions. A new level clears your personal marks. You can still review completed routes in colour under **Stats**.

Gold is rebuilt from completed routes when you open an existing save. Older saves did not record which player backtracked along each passage, so previously erased detours cannot be restored as private marks.

The world saves in this browser at this address. This experiment uses a separate save from the first multiplayer prototype. Reopening it restores the selected player, routes, exploration memory and progress with automatic play paused. Larger worlds take longer to rebuild. Use one tab to avoid overwriting progress. **New maze** replaces the current group after confirmation. This version needs no server and reports no analytics.

Run `node multiplayer/test.cjs` to verify shared goals, catch-up, overtaking, private exploration, shared solutions and restoring a saved world.

## Single player

[Play solo](https://infinite-maze.danielfschmidt.com/solo.html)

Open [solo.html](solo.html) in a browser. The game runs locally with no dependencies. Only the public site reports anonymous level counts. Each launch and each press of **New maze** starts a fresh random sequence.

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

## Engagement dashboard

[View engagement](https://infinite-maze.danielfschmidt.com/dashboard/). The activity feed records new named player signups, confirmed goal completions, shared maze entries, manual and Auto-explore switches, and map and 3D view changes. Signup and goal events come from database triggers. View and mode reports are best effort and use the player's existing credential to prevent impersonation. The shared game offers Auto-explore, while the separate solo game offers Auto-solve.

The traffic view counts landing page views, shared maze entries and solo opens per page document, plus landing views resulting in a shared maze entry. A random browser identifier stored locally is hashed by the server and is separate from named player records. Retention uses UTC days since a browser's first tracked shared maze entry, with day-one and day-seven cohorts restricted to completed observation days. Clearing browser storage creates a new visitor. Blocked or failed requests can cause undercounting. Daily tracking begins when the migration is installed; past event times and anonymous visitor histories cannot be reconstructed.

The existing `maze_sessions` endpoint and table remain available for earlier session-level generation counts. The dashboard refreshes on focus and every 30 seconds while active on the first page. Run `npm install`, `npm test`, `npm run test:play` and `npm run build` inside `analytics`. Copy text clicks appear in the dashboard activity log with the explorer and level. They measure clicks, not confirmed social posts. Apply `engagement.sql` after the existing `play.sql`, `solutions.sql` and `motion.sql`, followed by `copy-text.sql` in one transaction, then deploy `dist/index.mjs` to the existing Node 24 Neon Function `mazestats`. GitHub Pages serves the frontend separately. To try it locally with a disposable database, run `npm run dev` and open http://127.0.0.1:4180/dashboard/.
