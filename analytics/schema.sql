CREATE TABLE public.maze_sessions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  write_hash text NOT NULL UNIQUE,
  started_at timestamptz NOT NULL DEFAULT date_trunc('minute', now()),
  levels integer NOT NULL CHECK (levels BETWEEN 1 AND 1000000)
);
