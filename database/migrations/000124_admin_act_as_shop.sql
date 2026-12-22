-- « Agir comme cette boutique » (owner, 2026-12-22): an Atlas DZ admin opens a shop's seller space
-- for one hour and can do everything its owner can. The admin gets a SELLER_SUPPORT assignment
-- (valid one hour) instead of SELLER_OWNER, so « the shop owner » (emails, team, contacts) is never
-- the admin. Not a system role (no label, no shop): it never shows as a login space, in
-- « Changer d'espace », in the team or in the custom roles lists.

INSERT INTO identity.permissions (code, sensitivity, description) VALUES
  ('admin.sellers.act_as', 'SENSITIVE', 'Open a shop seller space for one hour and act as its owner (staff)');

INSERT INTO identity.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM identity.roles r
JOIN identity.permissions p ON p.code = 'admin.sellers.act_as'
WHERE r.code = 'PLATFORM_ADMIN';

INSERT INTO identity.roles (code, actor_type, assignment_scope_type, status, is_system, description)
VALUES ('SELLER_SUPPORT', 'seller_user', 'SELLER', 'ACTIVE', false,
        'Atlas DZ admin acting as the shop owner for one hour');

-- Same rights as the owner, now and later: owner grants are mirrored.
INSERT INTO identity.role_permissions (role_id, permission_id)
SELECT support.id, rp.permission_id
FROM identity.role_permissions rp
JOIN identity.roles owner_role ON owner_role.id = rp.role_id AND owner_role.code = 'SELLER_OWNER'
CROSS JOIN identity.roles support
WHERE support.code = 'SELLER_SUPPORT';

CREATE FUNCTION identity.mirror_owner_permissions() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  owner_id uuid := (SELECT id FROM identity.roles WHERE code = 'SELLER_OWNER');
  support_id uuid := (SELECT id FROM identity.roles WHERE code = 'SELLER_SUPPORT');
BEGIN
  IF TG_OP = 'INSERT' AND NEW.role_id = owner_id THEN
    INSERT INTO identity.role_permissions (role_id, permission_id)
    VALUES (support_id, NEW.permission_id) ON CONFLICT DO NOTHING;
  ELSIF TG_OP = 'DELETE' AND OLD.role_id = owner_id THEN
    DELETE FROM identity.role_permissions
    WHERE role_id = support_id AND permission_id = OLD.permission_id;
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER role_permissions_mirror_owner
AFTER INSERT OR DELETE ON identity.role_permissions
FOR EACH ROW EXECUTE FUNCTION identity.mirror_owner_permissions();

-- One row per « Agir comme cette boutique »: who, which shop, until when, when it ended.
CREATE TABLE identity.support_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_user_id uuid NOT NULL REFERENCES identity.users (id) ON DELETE RESTRICT,
  seller_id uuid NOT NULL REFERENCES sellers.sellers (id) ON DELETE RESTRICT,
  assignment_id uuid NOT NULL,
  session_id uuid NOT NULL,
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  ends_at timestamptz NOT NULL,
  ended_at timestamptz,
  CHECK (ends_at > started_at),
  CHECK (ended_at IS NULL OR ended_at >= started_at)
);
CREATE UNIQUE INDEX support_sessions_one_open_idx
  ON identity.support_sessions (staff_user_id) WHERE ended_at IS NULL;
CREATE INDEX support_sessions_open_ends_idx
  ON identity.support_sessions (ends_at) WHERE ended_at IS NULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'atlas_app') THEN
    GRANT SELECT, INSERT, UPDATE ON identity.support_sessions TO atlas_app;
  END IF;
END $$;
