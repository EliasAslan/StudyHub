-- Study Hub connector: lets Claude, ChatGPT and other MCP clients use the
-- account of a user who allowed it, read-only or read and write.
-- Not applied automatically. Run once against the production branch
-- (Neon console › SQL editor). Until it runs, the settings page says that the
-- connector is not set up yet; everything else works as before.
-- Every statement is idempotent; running it twice is harmless.
--
-- How it works: api/oauth.js and api/mcp.js call the functions below through
-- the Data API as the role "anonymous". They hold no database password. Each
-- function only acts for the user who owns the token it is given, and the
-- database itself refuses writes for a read-only connection. Tokens are
-- stored as SHA-256 hashes only.

CREATE TABLE IF NOT EXISTS public.connector_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  client_id text NOT NULL,
  client_name text NOT NULL DEFAULT '',
  access text NOT NULL DEFAULT 'read',
  created_at timestamptz NOT NULL DEFAULT now(),
  -- Set when the client has picked up its first token.
  connected_at timestamptz,
  last_used_at timestamptz,
  CONSTRAINT connector_grants_access_check CHECK (access IN ('read', 'write'))
);
CREATE INDEX IF NOT EXISTS connector_grants_user_idx ON public.connector_grants (user_id);

CREATE TABLE IF NOT EXISTS public.connector_tokens (
  hash bytea PRIMARY KEY,
  grant_id uuid NOT NULL REFERENCES public.connector_grants(id) ON DELETE CASCADE,
  kind text NOT NULL,
  expires_at timestamptz NOT NULL,
  -- Authorization codes only.
  redirect_uri text,
  challenge text,
  CONSTRAINT connector_tokens_kind_check CHECK (kind IN ('code', 'access', 'refresh'))
);
CREATE INDEX IF NOT EXISTS connector_tokens_grant_idx ON public.connector_tokens (grant_id);

-- Users see their own connections, switch the access level and disconnect.
-- Nobody reads the token table; only the functions below do.
ALTER TABLE public.connector_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.connector_tokens ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS studyhub_own_rows ON public.connector_grants;
CREATE POLICY studyhub_own_rows ON public.connector_grants FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
REVOKE ALL ON public.connector_grants, public.connector_tokens FROM PUBLIC, anonymous, authenticated;
GRANT SELECT, DELETE ON public.connector_grants TO authenticated;
GRANT UPDATE (access) ON public.connector_grants TO authenticated;

-- ---------------------------------------------------------------------------
-- Internal helpers
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.connector_hash(p_token text) RETURNS bytea
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT pg_catalog.sha256(pg_catalog.convert_to(p_token, 'UTF8'));
$$;

CREATE OR REPLACE FUNCTION public.connector_issue(p_grant uuid, p_kind text, p_ttl interval, p_redirect_uri text DEFAULT NULL, p_challenge text DEFAULT NULL) RETURNS text
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  -- Two random UUIDs: 244 random bits.
  v_token text := 'shc_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
BEGIN
  INSERT INTO public.connector_tokens (hash, grant_id, kind, expires_at, redirect_uri, challenge)
  VALUES (public.connector_hash(v_token), p_grant, p_kind, now() + p_ttl, p_redirect_uri, p_challenge);
  RETURN v_token;
END $$;

CREATE OR REPLACE FUNCTION public.connector_token_pair(p_grant uuid) RETURNS jsonb
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  DELETE FROM public.connector_tokens WHERE grant_id = p_grant AND expires_at < now();
  RETURN jsonb_build_object(
    'access', (SELECT g.access FROM public.connector_grants g WHERE g.id = p_grant),
    'access_token', public.connector_issue(p_grant, 'access', interval '1 hour'),
    'refresh_token', public.connector_issue(p_grant, 'refresh', interval '90 days'),
    'expires_in', 3600
  );
END $$;

/* The connection behind an access token, or no row. */
CREATE OR REPLACE FUNCTION public.connector_grant_of(p_token text) RETURNS SETOF public.connector_grants
LANGUAGE sql SET search_path = '' AS $$
  UPDATE public.connector_grants g SET last_used_at = now()
  FROM public.connector_tokens t
  WHERE t.hash = public.connector_hash(p_token) AND t.kind = 'access' AND t.expires_at > now() AND g.id = t.grant_id
  RETURNING g.*;
$$;

-- ---------------------------------------------------------------------------
-- Allowing a connection (called by the signed-in user on /connect)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.connector_authorize(p_client_id text, p_client_name text, p_redirect_uri text, p_challenge text, p_access text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_user uuid := auth.uid();
  v_grant uuid;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501'; END IF;
  IF p_access IS NULL OR p_access NOT IN ('read', 'write') OR coalesce(p_client_id, '') = '' OR coalesce(p_redirect_uri, '') = ''
     OR coalesce(p_challenge, '') !~ '^[A-Za-z0-9_-]{43}$' THEN
    RAISE EXCEPTION 'invalid request' USING ERRCODE = '22023';
  END IF;
  -- Connections that never finished or were not used for 90 days.
  DELETE FROM public.connector_grants g
  WHERE g.user_id = v_user
    AND NOT EXISTS (SELECT 1 FROM public.connector_tokens t WHERE t.grant_id = g.id AND t.expires_at > now());
  INSERT INTO public.connector_grants (user_id, client_id, client_name, access)
  VALUES (v_user, p_client_id, left(coalesce(p_client_name, ''), 80), p_access)
  RETURNING id INTO v_grant;
  RETURN public.connector_issue(v_grant, 'code', interval '2 minutes', p_redirect_uri, p_challenge);
END $$;

-- ---------------------------------------------------------------------------
-- Token endpoint (api/oauth.js). NULL means invalid_grant.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.connector_exchange(p_code text, p_client_id text, p_redirect_uri text, p_verifier text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_code public.connector_tokens;
BEGIN
  -- A code works once, whether or not the rest matches.
  DELETE FROM public.connector_tokens t WHERE t.hash = public.connector_hash(p_code) AND t.kind = 'code' RETURNING * INTO v_code;
  IF v_code.hash IS NULL OR v_code.expires_at <= now() OR v_code.redirect_uri IS DISTINCT FROM p_redirect_uri
     OR p_verifier IS NULL
     OR v_code.challenge IS DISTINCT FROM rtrim(translate(encode(public.connector_hash(p_verifier), 'base64'), '+/', '-_'), '=') THEN
    RETURN NULL;
  END IF;
  UPDATE public.connector_grants g SET connected_at = now(), last_used_at = now() WHERE g.id = v_code.grant_id AND g.client_id = p_client_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN public.connector_token_pair(v_code.grant_id);
END $$;

CREATE OR REPLACE FUNCTION public.connector_refresh(p_refresh_token text, p_client_id text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_grant uuid;
BEGIN
  -- Rotated. The old token stays good for a minute, for an answer that got
  -- lost on the way and for two refreshes at the same moment.
  UPDATE public.connector_tokens t SET expires_at = least(t.expires_at, now() + interval '1 minute')
  FROM public.connector_grants g
  WHERE t.hash = public.connector_hash(p_refresh_token) AND t.kind = 'refresh' AND t.expires_at > now()
    AND g.id = t.grant_id AND g.client_id = p_client_id
  RETURNING t.grant_id INTO v_grant;
  IF v_grant IS NULL THEN RETURN NULL; END IF;
  RETURN public.connector_token_pair(v_grant);
END $$;

-- ---------------------------------------------------------------------------
-- Data (api/mcp.js). NULL means the access token is not valid.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.connector_access(p_token text) RETURNS text
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT access FROM public.connector_grant_of(p_token);
$$;

CREATE OR REPLACE FUNCTION public.connector_read(p_token text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_grant public.connector_grants;
  v_table text;
  v_rows jsonb;
  v_out jsonb := '{}'::jsonb;
BEGIN
  SELECT * INTO v_grant FROM public.connector_grant_of(p_token);
  IF v_grant.id IS NULL THEN RETURN NULL; END IF;
  FOREACH v_table IN ARRAY ARRAY['programs', 'modules', 'topics', 'notes', 'homework', 'exams', 'links', 'lessons', 'study_sessions', 'checklist_items'] LOOP
    EXECUTE format('SELECT coalesce(jsonb_agg(to_jsonb(t) - ''user_id''), ''[]''::jsonb) FROM public.%I t WHERE t.user_id = $1 AND t.deleted_at IS NULL', v_table)
      INTO v_rows USING v_grant.user_id;
    v_out := v_out || jsonb_build_object(v_table, v_rows);
  END LOOP;
  SELECT coalesce(jsonb_agg(to_jsonb(s) - 'user_id' - 'email'), '[]'::jsonb) INTO v_rows FROM public.user_settings s WHERE s.user_id = v_grant.user_id;
  v_out := v_out || jsonb_build_object('user_settings', v_rows);
  RETURN jsonb_build_object('access', v_grant.access, 'tables', v_out);
END $$;

/*
 * p_changes: {"homework": [{"id": "…", "done": true}], …}. A row that exists
 * gets only the given columns, any other row is inserted. All or nothing.
 */
CREATE OR REPLACE FUNCTION public.connector_write(p_token text, p_changes jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_grant public.connector_grants;
  v_table text;
  v_row jsonb;
  v_cols text;
  v_count integer;
  v_written integer := 0;
BEGIN
  SELECT * INTO v_grant FROM public.connector_grant_of(p_token);
  IF v_grant.id IS NULL THEN RETURN NULL; END IF;
  IF v_grant.access <> 'write' THEN RETURN jsonb_build_object('error', 'read_only'); END IF;

  -- Parents first, because of the foreign keys.
  FOREACH v_table IN ARRAY ARRAY['programs', 'modules', 'topics', 'notes', 'homework', 'exams', 'links', 'lessons', 'study_sessions', 'checklist_items'] LOOP
    FOR v_row IN SELECT value FROM jsonb_array_elements(coalesce(p_changes -> v_table, '[]'::jsonb)) LOOP
      IF coalesce(v_row ->> 'id', '') = '' OR v_row ? 'user_id' THEN
        RAISE EXCEPTION 'invalid row for %', v_table USING ERRCODE = '22023';
      END IF;
      SELECT string_agg(quote_ident(k), ', ' ORDER BY k) INTO v_cols FROM jsonb_object_keys(v_row) k;
      EXECUTE format('UPDATE public.%1$I t SET (%2$s) = (SELECT %2$s FROM jsonb_populate_record(NULL::public.%1$I, $1)) WHERE t.user_id = $2 AND t.id = $3', v_table, v_cols)
        USING v_row, v_grant.user_id, v_row ->> 'id';
      GET DIAGNOSTICS v_count = ROW_COUNT;
      IF v_count = 0 THEN
        EXECUTE format('INSERT INTO public.%1$I (user_id, %2$s) SELECT $2, %2$s FROM jsonb_populate_record(NULL::public.%1$I, $1)', v_table, v_cols)
          USING v_row, v_grant.user_id;
      END IF;
      v_written := v_written + 1;
    END LOOP;
  END LOOP;

  -- From the settings only the free days can be changed.
  IF p_changes ? 'free_days' THEN
    IF jsonb_typeof(p_changes -> 'free_days') <> 'array' THEN RAISE EXCEPTION 'invalid free_days' USING ERRCODE = '22023'; END IF;
    INSERT INTO public.user_settings AS s (user_id, free_days, updated_at)
    VALUES (v_grant.user_id, p_changes -> 'free_days', (extract(epoch FROM clock_timestamp()) * 1000)::bigint)
    ON CONFLICT (user_id) DO UPDATE SET free_days = excluded.free_days, updated_at = excluded.updated_at;
    v_written := v_written + 1;
  END IF;
  RETURN jsonb_build_object('written', v_written);
END $$;

-- New functions are open to everybody by default: close all, then open the
-- six that are meant to be called.
REVOKE ALL ON FUNCTION
  public.connector_hash(text),
  public.connector_issue(uuid, text, interval, text, text),
  public.connector_token_pair(uuid),
  public.connector_grant_of(text),
  public.connector_authorize(text, text, text, text, text),
  public.connector_exchange(text, text, text, text),
  public.connector_refresh(text, text),
  public.connector_access(text),
  public.connector_read(text),
  public.connector_write(text, jsonb)
FROM PUBLIC, anonymous, authenticated;
GRANT EXECUTE ON FUNCTION public.connector_authorize(text, text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION
  public.connector_exchange(text, text, text, text),
  public.connector_refresh(text, text),
  public.connector_access(text),
  public.connector_read(text),
  public.connector_write(text, jsonb)
TO anonymous;

-- The Data API caches the schema; make it look again.
NOTIFY pgrst, 'reload schema';
