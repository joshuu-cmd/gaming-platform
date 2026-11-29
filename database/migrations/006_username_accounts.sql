ALTER TABLE account_users ADD COLUMN IF NOT EXISTS username TEXT;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'account_users' AND column_name = 'display_name'
  ) THEN
    UPDATE account_users
    SET username = COALESCE(NULLIF(display_name, ''), SPLIT_PART(email, '@', 1))
    WHERE username IS NULL;
  ELSE
    UPDATE account_users SET username = 'user_' || id::text WHERE username IS NULL;
  END IF;
END $$;

WITH duplicates AS (
  SELECT id,
         username,
         ROW_NUMBER() OVER (PARTITION BY username ORDER BY created_at, id) AS duplicate_number
  FROM account_users
)
UPDATE account_users u
SET username = u.username || '_' || duplicates.duplicate_number
FROM duplicates
WHERE u.id = duplicates.id AND duplicates.duplicate_number > 1;

ALTER TABLE account_users ALTER COLUMN username SET NOT NULL;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_index i
    JOIN pg_class index_relation ON index_relation.oid = i.indexrelid
    JOIN pg_attribute username_column
      ON username_column.attrelid = i.indrelid
     AND username_column.attnum = i.indkey[0]
    WHERE i.indrelid = 'account_users'::regclass
      AND index_relation.relname = 'account_users_username_unique'
      AND i.indisunique
      AND i.indpred IS NULL
      AND i.indexprs IS NULL
      AND i.indnatts = 1
      AND username_column.attname = 'username'
  ) THEN
    ALTER TABLE account_users ADD CONSTRAINT account_users_username_unique UNIQUE (username);
  END IF;
END $$;
ALTER TABLE account_users DROP COLUMN IF EXISTS email;
ALTER TABLE account_users DROP COLUMN IF EXISTS phone_e164;
ALTER TABLE account_users DROP COLUMN IF EXISTS display_name;
ALTER TABLE account_users DROP COLUMN IF EXISTS email_verified_at;
ALTER TABLE account_users DROP COLUMN IF EXISTS phone_verified_at;
