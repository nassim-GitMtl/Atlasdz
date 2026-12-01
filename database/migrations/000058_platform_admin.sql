-- Two staff levels. The platform administrator (the owner) keeps every staff power and manages
-- the staff team. Staff members (MARKETPLACE_STAFF) do the approval work: sellers, products,
-- product edits, offers, the verified badge, hiding reviews and questions, reports and escalated
-- support. Suspending sellers, closing accounts, deleting offers, products, reviews or photos,
-- categories and the audit log become the administrator's.
INSERT INTO identity.permissions (code, sensitivity, description) VALUES
  ('staff.manage', 'SENSITIVE', 'Invite and remove marketplace staff members (administrator)');

INSERT INTO identity.roles (code, actor_type, assignment_scope_type, status, is_system, description)
VALUES ('PLATFORM_ADMIN', 'staff', 'GLOBAL', 'ACTIVE', true,
  'Marketplace administrator: every staff power and the staff team');

-- The administrator gets every permission staff have today, plus staff management.
INSERT INTO identity.role_permissions (role_id, permission_id)
SELECT admin.id, rp.permission_id
FROM identity.roles admin
JOIN identity.roles staff ON staff.code = 'MARKETPLACE_STAFF'
JOIN identity.role_permissions rp ON rp.role_id = staff.id AND rp.revoked_at IS NULL
WHERE admin.code = 'PLATFORM_ADMIN';
INSERT INTO identity.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM identity.roles r
JOIN identity.permissions p ON p.code = 'staff.manage'
WHERE r.code = 'PLATFORM_ADMIN';

-- Staff members keep the approval work only (the grants stay, marked revoked, for history).
UPDATE identity.role_permissions rp
SET revoked_at = transaction_timestamp(),
    revoke_reason = 'Administrator only since 000058 (two staff levels)'
FROM identity.roles r, identity.permissions p
WHERE rp.role_id = r.id AND rp.permission_id = p.id AND rp.revoked_at IS NULL
  AND r.code = 'MARKETPLACE_STAFF'
  AND p.code IN ('account.manage', 'seller.manage', 'catalog.manage');

-- Staff accounts created so far were made by the operator from the command line: they become
-- administrators (staff members are invited by an administrator from now on).
INSERT INTO identity.user_role_assignments
  (user_id, role_id, actor_type, scope_type, granted_reason)
SELECT a.user_id, admin.id, 'staff', 'GLOBAL', 'Operator-created staff account (000058)'
FROM identity.user_role_assignments a
JOIN identity.roles staff ON staff.id = a.role_id AND staff.code = 'MARKETPLACE_STAFF'
JOIN identity.roles admin ON admin.code = 'PLATFORM_ADMIN'
WHERE a.revoked_at IS NULL;
UPDATE identity.user_role_assignments a
SET revoked_at = transaction_timestamp(),
    revoke_reason = 'Became platform administrator (000058)'
FROM identity.roles staff
WHERE staff.id = a.role_id AND staff.code = 'MARKETPLACE_STAFF' AND a.revoked_at IS NULL
  AND EXISTS (
    SELECT 1 FROM identity.user_role_assignments b
    JOIN identity.roles admin ON admin.id = b.role_id AND admin.code = 'PLATFORM_ADMIN'
    WHERE b.user_id = a.user_id AND b.revoked_at IS NULL
  );
