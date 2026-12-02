-- 235/236 rename models_list_config but PostgreSQL does not rewrite field
-- references inside PL/pgSQL trigger bodies. Repair the existing function in
-- place so installations with additional auth-cache comparisons keep them.
-- Fresh official installations also need model-allowlist changes to invalidate
-- cached admission snapshots. Do not change already-applied migration files.
DO $migration$
DECLARE
    original_definition TEXT;
    repaired_definition TEXT;
    update_guard CONSTANT TEXT := '(IF[[:space:]]+TG_OP[[:space:]]*=[[:space:]]*''UPDATE'')';
    allowlist_comparison CONSTANT TEXT := 'OLD[[:space:]]*\.[[:space:]]*model_allowlist[[:space:]]+IS[[:space:]]+NOT[[:space:]]+DISTINCT[[:space:]]+FROM[[:space:]]+NEW[[:space:]]*\.[[:space:]]*model_allowlist';
BEGIN
    original_definition := pg_get_functiondef('enqueue_group_auth_cache_invalidation()'::regprocedure);
    repaired_definition := regexp_replace(
        original_definition,
        '(\mOLD|\mNEW)([[:space:]]*\.[[:space:]]*)models_list_config\M',
        '\1\2model_allowlist',
        'gi'
    );

    IF repaired_definition !~* allowlist_comparison THEN
        -- This is the no-change UPDATE guard from migrations 184/186/193.
        -- Fail loudly on an unexpected body rather than replacing a custom
        -- function wholesale or silently losing durable cache invalidation.
        IF repaired_definition !~* update_guard THEN
            RAISE EXCEPTION 'Cannot repair group auth-cache trigger: UPDATE guard not found';
        END IF;
        repaired_definition := regexp_replace(
            repaired_definition,
            update_guard,
            '\1' || E'\n       AND OLD.model_allowlist IS NOT DISTINCT FROM NEW.model_allowlist',
            'i'
        );
    END IF;

    IF repaired_definition IS DISTINCT FROM original_definition THEN
        EXECUTE repaired_definition;
    END IF;
END;
$migration$;
