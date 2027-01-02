-- NULL means the run began before walking distance was recorded.
ALTER TABLE public.maze_players ADD COLUMN steps integer DEFAULT 0;
UPDATE public.maze_players SET steps=NULL WHERE explored <> '[]'::jsonb;
ALTER TABLE public.maze_solutions ADD COLUMN efficiency integer,
  ADD COLUMN passages jsonb;
CREATE INDEX maze_solutions_level ON public.maze_solutions(level);
CREATE TABLE public.maze_images (
  id text PRIMARY KEY,
  svg text NOT NULL,
  solution integer UNIQUE REFERENCES public.maze_solutions(revision)
);
