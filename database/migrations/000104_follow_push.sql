-- Followed shops on the phone (owner, 2026-12-18): a follower gets a notification when the shop
-- puts a new product online, at most one a day per shop (the last one is noted here).
ALTER TABLE commerce.shop_follows ADD COLUMN pushed_at timestamptz;
