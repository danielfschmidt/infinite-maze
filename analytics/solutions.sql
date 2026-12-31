CREATE TABLE public.maze_solutions (
  revision integer PRIMARY KEY,
  player integer NOT NULL REFERENCES public.maze_players(id),
  level integer NOT NULL,
  route jsonb NOT NULL,
  UNIQUE (player, level)
);
