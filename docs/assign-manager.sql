-- Run as the database owner after the manager signs up through /account/register.
-- Replace the email with the verified account and property slug with the target stay.
BEGIN;
UPDATE users
SET role = 'manager'
WHERE lower(email) = lower('manager@example.com');

UPDATE properties
SET manager_id = (SELECT id FROM users WHERE lower(email) = lower('manager@example.com'))
WHERE slug = 'casa-marea'
  AND EXISTS (SELECT 1 FROM users WHERE lower(email) = lower('manager@example.com') AND role = 'manager');
COMMIT;
