-- Run against olga_connect_dev. Replace [] with grants_json from read-prod-admin-grants.sql.
BEGIN;

DO $provision$
DECLARE
    tenant_id constant text := '9972baa6-9591-43d7-8b13-59da8e6f1a72';
    subject_hash constant text := encode(sha256(convert_to('12cb9c4b-2756-4084-9298-0ad4ebb0a06a', 'UTF8')), 'hex');
    prod_grants constant jsonb := $grants$[]$grants$::jsonb;
    principal_id text;
    principal_status text;
    inserted_grants integer;
BEGIN
    IF current_database() <> 'olga_connect_dev' THEN
        RAISE EXCEPTION 'Run this script only against olga_connect_dev';
    END IF;

    IF jsonb_array_length(prod_grants) = 0 THEN
        RAISE EXCEPTION 'A nonempty production grants_json value is required';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM jsonb_to_recordset(prod_grants) AS g(community_id text, expires_at timestamptz)
        LEFT JOIN core.community AS c ON c.community_id = g.community_id AND c.status = 'ACTIVE'
        WHERE c.community_id IS NULL OR g.expires_at <= now()
    ) THEN
        RAISE EXCEPTION 'A production grant has expired or its community ID is missing or inactive in dev';
    END IF;

    INSERT INTO iam.admin_principal (
        admin_principal_id, identity_provider, provider_tenant_id, provider_subject_hash, display_name, status
    ) VALUES (
        'adm_' || replace(gen_random_uuid()::text, '-', ''), 'ENTRA', tenant_id, subject_hash, 'Ol-ga Technologies', 'ACTIVE'
    ) ON CONFLICT (identity_provider, provider_tenant_id, provider_subject_hash) DO NOTHING;

    SELECT p.admin_principal_id, p.status INTO STRICT principal_id, principal_status
    FROM iam.admin_principal AS p
    WHERE p.identity_provider = 'ENTRA'
      AND p.provider_tenant_id = tenant_id
      AND p.provider_subject_hash = subject_hash
    FOR UPDATE;

    IF principal_status <> 'ACTIVE' THEN
        RAISE EXCEPTION 'The existing dev admin principal is inactive. Review its status before granting access';
    END IF;

    INSERT INTO iam.admin_community_access (
        admin_principal_id, community_id, role_code, status, granted_at, expires_at
    )
    SELECT DISTINCT principal_id, g.community_id, 'Olga.CommunityAdmin', 'ACTIVE', now(), g.expires_at
    FROM jsonb_to_recordset(prod_grants) AS g(community_id text, expires_at timestamptz)
    WHERE NOT EXISTS (
        SELECT 1
        FROM iam.admin_community_access AS existing
        WHERE existing.admin_principal_id = principal_id
          AND existing.community_id = g.community_id
          AND existing.role_code = 'Olga.CommunityAdmin'
          AND existing.status = 'ACTIVE'
          AND existing.revoked_at IS NULL
          AND (existing.expires_at IS NULL OR existing.expires_at > now())
    );

    GET DIAGNOSTICS inserted_grants = ROW_COUNT;
    RAISE NOTICE 'Dev admin principal %. Company grants added: %', principal_id, inserted_grants;
END;
$provision$;

COMMIT;
