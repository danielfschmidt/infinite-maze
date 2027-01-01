-- Apply after play.sql and solutions.sql. Existing rows have no event times.
CREATE TABLE public.maze_activity (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  player integer NOT NULL REFERENCES public.maze_players(id),
  kind text NOT NULL CHECK (kind IN ('signup','level','enter','explore','manual','3d','map')),
  level integer CHECK (level > 0),
  event_key text UNIQUE,
  occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.maze_visits (
  visit_hash text NOT NULL,
  visitor_hash text NOT NULL,
  stage text NOT NULL CHECK (stage IN ('landing','maze','solo')),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (visit_hash, stage)
);
CREATE INDEX maze_visits_time ON public.maze_visits (occurred_at);
CREATE INDEX maze_visits_visitor ON public.maze_visits (visitor_hash, stage, occurred_at);
CREATE TABLE public.maze_engagement_start (started_at timestamptz NOT NULL DEFAULT now());
INSERT INTO public.maze_engagement_start DEFAULT VALUES;

CREATE FUNCTION public.maze_log_signup() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO public.maze_activity(player,kind) VALUES (NEW.id,'signup');
  RETURN NEW;
END;
$$;
CREATE TRIGGER maze_log_signup AFTER INSERT ON public.maze_players
FOR EACH ROW EXECUTE FUNCTION public.maze_log_signup();

CREATE FUNCTION public.maze_log_level() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO public.maze_activity(player,kind,level) VALUES (NEW.player,'level',NEW.level);
  RETURN NEW;
END;
$$;
CREATE TRIGGER maze_log_level AFTER INSERT ON public.maze_solutions
FOR EACH ROW EXECUTE FUNCTION public.maze_log_level();
