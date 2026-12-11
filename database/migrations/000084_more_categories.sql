-- More categories (owner, 2026-12-11): jewelry, fashion by audience, bags and shoes, decoration,
-- baby, cars and motorbikes. « Sport et loisirs » already exists. Staff can rename them later.
INSERT INTO catalog.categories (slug, title_fr, title_ar, title_en, status, moderation_status, restriction_class)
VALUES
  ('bijoux-montres', 'Bijoux et montres', 'المجوهرات والساعات', 'Jewelry and watches', 'ACTIVE', 'APPROVED', 'STANDARD'),
  ('mode-femme', 'Mode femme', 'أزياء نسائية', 'Women''s fashion', 'ACTIVE', 'APPROVED', 'STANDARD'),
  ('mode-homme', 'Mode homme', 'أزياء رجالية', 'Men''s fashion', 'ACTIVE', 'APPROVED', 'STANDARD'),
  ('mode-enfant', 'Mode enfant', 'أزياء الأطفال', 'Kids'' fashion', 'ACTIVE', 'APPROVED', 'STANDARD'),
  ('sacs-chaussures', 'Sacs et chaussures', 'الحقائب والأحذية', 'Bags and shoes', 'ACTIVE', 'APPROVED', 'STANDARD'),
  ('decoration', 'Décoration', 'الديكور', 'Home decor', 'ACTIVE', 'APPROVED', 'STANDARD'),
  ('bebe-puericulture', 'Bébé et puériculture', 'مستلزمات الرضّع', 'Baby', 'ACTIVE', 'APPROVED', 'STANDARD'),
  ('auto-moto', 'Auto et moto', 'السيارات والدراجات النارية', 'Cars and motorbikes', 'ACTIVE', 'APPROVED', 'STANDARD')
ON CONFLICT (slug) DO NOTHING;
