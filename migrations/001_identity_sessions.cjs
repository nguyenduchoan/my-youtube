const up = (pgm) => {
  pgm.sql(`
    CREATE TABLE households (
      id uuid PRIMARY KEY,
      label varchar(100) NOT NULL,
      created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT households_label_not_blank CHECK (char_length(btrim(label)) BETWEEN 1 AND 100)
    );

    CREATE TABLE parent_users (
      id uuid PRIMARY KEY,
      household_id uuid NOT NULL,
      auth_subject varchar(255) NOT NULL,
      created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT parent_users_auth_subject_not_blank CHECK (
        char_length(btrim(auth_subject)) BETWEEN 1 AND 255
      ),
      CONSTRAINT parent_users_household_fk
        FOREIGN KEY (household_id) REFERENCES households(id) ON DELETE RESTRICT,
      CONSTRAINT parent_users_household_id_id_unique UNIQUE (household_id, id),
      CONSTRAINT parent_users_auth_subject_unique UNIQUE (auth_subject)
    );

    CREATE FUNCTION reject_parent_user_auth_subject_change()
    RETURNS trigger
    LANGUAGE plpgsql
    AS $$
    BEGIN
      IF NEW.auth_subject IS DISTINCT FROM OLD.auth_subject THEN
        RAISE EXCEPTION 'parent_users.auth_subject is immutable';
      END IF;
      RETURN NEW;
    END;
    $$;

    CREATE TRIGGER parent_users_auth_subject_immutable
      BEFORE UPDATE ON parent_users
      FOR EACH ROW
      EXECUTE FUNCTION reject_parent_user_auth_subject_change();

    CREATE TABLE child_profiles (
      id uuid PRIMARY KEY,
      household_id uuid NOT NULL,
      profile_key varchar(64) NOT NULL,
      pin_verifier text,
      version integer NOT NULL DEFAULT 0,
      created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT child_profiles_profile_key_not_blank CHECK (
        char_length(btrim(profile_key)) BETWEEN 1 AND 64
      ),
      CONSTRAINT child_profiles_version_non_negative CHECK (version >= 0),
      CONSTRAINT child_profiles_household_fk
        FOREIGN KEY (household_id) REFERENCES households(id) ON DELETE RESTRICT,
      CONSTRAINT child_profiles_household_id_id_unique UNIQUE (household_id, id),
      CONSTRAINT child_profiles_one_per_household UNIQUE (household_id)
    );

    CREATE TABLE pin_rate_limits (
      household_id uuid PRIMARY KEY,
      child_profile_id uuid NOT NULL,
      failed_attempts integer NOT NULL DEFAULT 0,
      window_started_at timestamptz,
      locked_until timestamptz,
      verification_token uuid,
      verification_expires_at timestamptz,
      version integer NOT NULL DEFAULT 0,
      updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT pin_rate_limits_failed_attempts_non_negative CHECK (failed_attempts >= 0),
      CONSTRAINT pin_rate_limits_version_non_negative CHECK (version >= 0),
      CONSTRAINT pin_rate_limits_verification_lease_consistent CHECK (
        (verification_token IS NULL AND verification_expires_at IS NULL)
        OR (
          verification_token IS NOT NULL
          AND verification_expires_at IS NOT NULL
        )
      ),
      CONSTRAINT pin_rate_limits_household_fk
        FOREIGN KEY (household_id) REFERENCES households(id) ON DELETE RESTRICT,
      CONSTRAINT pin_rate_limits_child_household_fk
        FOREIGN KEY (household_id, child_profile_id)
        REFERENCES child_profiles(household_id, id) ON DELETE RESTRICT,
      CONSTRAINT pin_rate_limits_child_unique UNIQUE (child_profile_id)
    );

    CREATE TABLE app_sessions (
      id uuid PRIMARY KEY,
      household_id uuid NOT NULL,
      parent_user_id uuid NOT NULL,
      child_profile_id uuid,
      mode varchar(16) NOT NULL,
      version integer NOT NULL DEFAULT 0,
      expires_at timestamptz NOT NULL,
      revoked_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT app_sessions_mode_valid CHECK (mode IN ('PARENT', 'CHILD')),
      CONSTRAINT app_sessions_version_non_negative CHECK (version >= 0),
      CONSTRAINT app_sessions_mode_child_consistent CHECK (
        (mode = 'PARENT' AND child_profile_id IS NULL)
        OR (mode = 'CHILD' AND child_profile_id IS NOT NULL)
      ),
      CONSTRAINT app_sessions_household_fk
        FOREIGN KEY (household_id) REFERENCES households(id) ON DELETE RESTRICT,
      CONSTRAINT app_sessions_parent_household_fk
        FOREIGN KEY (household_id, parent_user_id)
        REFERENCES parent_users(household_id, id) ON DELETE RESTRICT,
      CONSTRAINT app_sessions_child_household_fk
        FOREIGN KEY (household_id, child_profile_id)
        REFERENCES child_profiles(household_id, id) ON DELETE RESTRICT
    );

    CREATE INDEX app_sessions_active_lookup_idx
      ON app_sessions (household_id, id, expires_at)
      WHERE revoked_at IS NULL;
    CREATE INDEX app_sessions_parent_lookup_idx
      ON app_sessions (household_id, parent_user_id, expires_at DESC)
      WHERE revoked_at IS NULL;
    CREATE INDEX app_sessions_child_lookup_idx
      ON app_sessions (household_id, child_profile_id, expires_at DESC)
      WHERE child_profile_id IS NOT NULL AND revoked_at IS NULL;
  `);
};

const down = (pgm) => {
  pgm.sql(`
    DROP TABLE app_sessions;
    DROP TABLE pin_rate_limits;
    DROP TABLE child_profiles;
    DROP TRIGGER parent_users_auth_subject_immutable ON parent_users;
    DROP FUNCTION reject_parent_user_auth_subject_change();
    DROP TABLE parent_users;
    DROP TABLE households;
  `);
};

module.exports = { up, down };
