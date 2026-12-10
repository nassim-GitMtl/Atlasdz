-- Custom roles: the administrator builds roles for the Atlas DZ team, a shop owner builds roles
-- for the shop's team. A role is a set of features, each with « Voir » (read) and « Modifier »
-- (change) switches; the switches map onto the permission codes below. The administrator and
-- owner roles stay full and fixed (system roles). Each member holds one role.
--
-- Broad codes are split so each switch protects real routes: reads get their own code, and
-- account.manage (administrator) is split by feature. Every system role keeps exactly what it
-- could do before: it receives the new codes matching the codes it already held.

-- A custom role belongs to the Atlas DZ team (seller_id NULL) or to one shop.
ALTER TABLE identity.roles
  ADD COLUMN label text CHECK (label IS NULL OR char_length(btrim(label)) BETWEEN 2 AND 60),
  ADD COLUMN seller_id uuid REFERENCES sellers.sellers (id) ON DELETE RESTRICT,
  ADD COLUMN created_by uuid REFERENCES identity.users (id) ON DELETE RESTRICT,
  ADD COLUMN updated_at timestamptz,
  ADD CONSTRAINT roles_custom_shape_check CHECK (
    is_system
    OR (label IS NOT NULL
        AND ((actor_type = 'staff' AND assignment_scope_type = 'GLOBAL' AND seller_id IS NULL)
          OR (actor_type = 'seller_user' AND assignment_scope_type = 'SELLER'
              AND seller_id IS NOT NULL)))
    -- Local/test fixture roles (no label) predate custom roles.
    OR (label IS NULL AND seller_id IS NULL)
  );

-- One active role per name, per team.
CREATE UNIQUE INDEX roles_custom_label_idx
  ON identity.roles (
    COALESCE(seller_id, '00000000-0000-0000-0000-000000000000'::uuid),
    lower(btrim(label))
  )
  WHERE label IS NOT NULL AND status = 'ACTIVE';
CREATE INDEX roles_seller_idx ON identity.roles (seller_id) WHERE seller_id IS NOT NULL;

INSERT INTO identity.permissions (code, sensitivity, description) VALUES
  -- Atlas DZ team: reads.
  ('admin.sellers.view', 'STANDARD', 'See shops, their applications and profile changes (staff)'),
  ('admin.products.view', 'STANDARD', 'See proposed products waiting for review (staff)'),
  ('admin.offers.view', 'STANDARD', 'See offers waiting for review and approval settings (staff)'),
  ('admin.orders.view', 'STANDARD', 'See marketplace orders and late orders (staff)'),
  ('admin.support.view', 'STANDARD', 'See escalated support requests (staff)'),
  ('admin.moderation.view', 'STANDARD', 'See reports, reviews and questions to moderate (staff)'),
  ('admin.customers.view', 'SENSITIVE', 'See customer accounts (staff)'),
  ('admin.catalog.view', 'STANDARD', 'See categories and their commission (staff)'),
  ('admin.billing.view', 'SENSITIVE', 'See revenue, bills, ad places and shop credit (staff)'),
  ('admin.delivery.view', 'STANDARD', 'See Atlas DZ courier accounts and prices (staff)'),
  ('admin.audit.view', 'SENSITIVE', 'Read the audit log (staff)'),
  -- Atlas DZ team: changes split from account.manage.
  ('customer.manage', 'SENSITIVE', 'Close customer accounts (staff)'),
  ('billing.manage', 'SENSITIVE', 'Decide payments, bills, ad places and shop credit (staff)'),
  ('delivery.admin', 'SENSITIVE', 'Manage Atlas DZ courier accounts, fees and shop delivery (staff)'),
  -- Shops: features that shared offer.* or product.submit.
  ('shop.coupons.view', 'STANDARD', 'See the shop coupons'),
  ('shop.coupons.manage', 'STANDARD', 'Create, pause and end shop coupons'),
  ('shop.products.view', 'STANDARD', 'See the shop product proposals'),
  ('shop.profile.view', 'STANDARD', 'See the shop profile (name, descriptions, logo)'),
  ('shop.profile.manage', 'SENSITIVE', 'Change the shop profile, legal details and holidays'),
  ('shop.billing.view', 'STANDARD', 'See the shop plan, bills and promotions'),
  ('shop.billing.manage', 'SENSITIVE', 'Pay, change the plan and buy promotions for the shop'),
  ('shop.reviews.view', 'STANDARD', 'See reviews and questions about the shop');

-- System roles keep what they could do: a role holding the old code gets the new one.
INSERT INTO identity.role_permissions (role_id, permission_id)
SELECT DISTINCT r.id, np.id
FROM (VALUES
  ('staff', 'seller.approve', 'admin.sellers.view'),
  ('staff', 'product.review', 'admin.products.view'),
  ('staff', 'offer.approve', 'admin.offers.view'),
  ('staff', 'offer.approve', 'admin.products.view'),
  ('staff', 'support.escalations', 'admin.orders.view'),
  ('staff', 'support.escalations', 'admin.support.view'),
  ('staff', 'review.moderate', 'admin.moderation.view'),
  ('staff', 'catalog.manage', 'admin.catalog.view'),
  ('staff', 'account.manage', 'admin.customers.view'),
  ('staff', 'account.manage', 'admin.billing.view'),
  ('staff', 'account.manage', 'admin.delivery.view'),
  ('staff', 'account.manage', 'admin.audit.view'),
  ('staff', 'account.manage', 'admin.sellers.view'),
  ('staff', 'account.manage', 'admin.moderation.view'),
  ('staff', 'account.manage', 'admin.catalog.view'),
  ('staff', 'account.manage', 'customer.manage'),
  ('staff', 'account.manage', 'billing.manage'),
  ('staff', 'account.manage', 'delivery.admin'),
  ('staff', 'account.manage', 'seller.manage'),
  ('staff', 'account.manage', 'catalog.manage'),
  ('staff', 'account.manage', 'review.moderate'),
  ('staff', 'account.manage', 'marketplace.dashboard'),
  ('seller_user', 'offer.read', 'shop.coupons.view'),
  ('seller_user', 'offer.read', 'shop.billing.view'),
  ('seller_user', 'offer.update', 'shop.coupons.view'),
  ('seller_user', 'offer.update', 'shop.coupons.manage'),
  ('seller_user', 'offer.update', 'shop.profile.view'),
  ('seller_user', 'offer.update', 'shop.profile.manage'),
  ('seller_user', 'offer.create', 'shop.billing.view'),
  ('seller_user', 'offer.create', 'shop.billing.manage'),
  ('seller_user', 'product.submit', 'shop.products.view'),
  ('seller_user', 'review.reply', 'shop.reviews.view')
) AS map(actor_type, old_code, new_code)
JOIN identity.roles r ON r.actor_type = map.actor_type AND r.is_system AND r.status = 'ACTIVE'
JOIN identity.permissions op ON op.code = map.old_code
JOIN identity.role_permissions rp
  ON rp.role_id = r.id AND rp.permission_id = op.id AND rp.revoked_at IS NULL
JOIN identity.permissions np ON np.code = map.new_code
WHERE NOT EXISTS (
  SELECT 1 FROM identity.role_permissions have
  WHERE have.role_id = r.id AND have.permission_id = np.id AND have.revoked_at IS NULL
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'atlas_app') THEN
    GRANT SELECT, INSERT, UPDATE ON identity.roles, identity.role_permissions TO atlas_app;
  END IF;
END $$;
