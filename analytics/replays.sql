-- A replay is created only when the player chooses to share.
CREATE TABLE public.maze_replays (
  id text PRIMARY KEY,
  solution integer UNIQUE REFERENCES public.maze_solutions(revision),
  snapshot jsonb NOT NULL
);
