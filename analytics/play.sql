CREATE TABLE public.maze_players (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nickname text NOT NULL CHECK (length(nickname) BETWEEN 1 AND 20),
  name_key text NOT NULL UNIQUE,
  key_hash text NOT NULL UNIQUE,
  seen_at timestamptz NOT NULL DEFAULT now(),
  seq integer NOT NULL DEFAULT 0,
  batch text,
  solved integer NOT NULL DEFAULT 0,
  trail jsonb NOT NULL,
  explored jsonb NOT NULL DEFAULT '[]'
);
