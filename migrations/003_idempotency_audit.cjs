const up = (pgm) => {
  pgm.sql(`
    CREATE TABLE idempotency_records (
      id uuid PRIMARY KEY,
      household_id uuid NOT NULL,
      actor_parent_user_id uuid NOT NULL,
      operation varchar(64) NOT NULL,
      idempotency_key varchar(128) NOT NULL,
      request_fingerprint char(64) NOT NULL,
      response_status smallint NOT NULL,
      response_body jsonb NOT NULL,
      created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT idempotency_records_operation_valid CHECK (
        operation IN ('ADD_VIDEO', 'REVIEW_VIDEO', 'REVOKE_VIDEO')
      ),
      CONSTRAINT idempotency_records_key_not_blank CHECK (
        char_length(btrim(idempotency_key)) BETWEEN 1 AND 128
      ),
      CONSTRAINT idempotency_records_fingerprint_valid CHECK (
        request_fingerprint ~ '^[a-f0-9]{64}$'
      ),
      CONSTRAINT idempotency_records_response_status_valid CHECK (
        response_status BETWEEN 100 AND 599
      ),
      CONSTRAINT idempotency_records_household_fk
        FOREIGN KEY (household_id) REFERENCES households(id) ON DELETE RESTRICT,
      CONSTRAINT idempotency_records_actor_household_fk
        FOREIGN KEY (household_id, actor_parent_user_id)
        REFERENCES parent_users(household_id, id) ON DELETE RESTRICT,
      CONSTRAINT idempotency_records_household_actor_operation_key_unique
        UNIQUE (household_id, actor_parent_user_id, operation, idempotency_key)
    );

    CREATE TABLE idempotency_reservations (
      id uuid PRIMARY KEY,
      household_id uuid NOT NULL,
      actor_parent_user_id uuid NOT NULL,
      operation varchar(64) NOT NULL,
      idempotency_key varchar(128) NOT NULL,
      request_fingerprint char(64) NOT NULL,
      reservation_token uuid NOT NULL,
      lease_expires_at timestamptz NOT NULL,
      created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT idempotency_reservations_operation_valid CHECK (
        operation IN ('ADD_VIDEO', 'REVIEW_VIDEO', 'REVOKE_VIDEO')
      ),
      CONSTRAINT idempotency_reservations_key_not_blank CHECK (
        char_length(btrim(idempotency_key)) BETWEEN 1 AND 128
      ),
      CONSTRAINT idempotency_reservations_fingerprint_valid CHECK (
        request_fingerprint ~ '^[a-f0-9]{64}$'
      ),
      CONSTRAINT idempotency_reservations_household_fk
        FOREIGN KEY (household_id) REFERENCES households(id) ON DELETE RESTRICT,
      CONSTRAINT idempotency_reservations_actor_household_fk
        FOREIGN KEY (household_id, actor_parent_user_id)
        REFERENCES parent_users(household_id, id) ON DELETE RESTRICT,
      CONSTRAINT idempotency_reservations_scope_unique
        UNIQUE (household_id, actor_parent_user_id, operation, idempotency_key)
    );

    CREATE TABLE audit_events (
      id uuid PRIMARY KEY,
      household_id uuid NOT NULL,
      actor_parent_user_id uuid,
      action varchar(64) NOT NULL,
      resource_type varchar(32) NOT NULL,
      resource_id uuid NOT NULL,
      request_id varchar(128),
      outcome varchar(16) NOT NULL,
      created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT audit_events_action_valid CHECK (action ~ '^[A-Z][A-Z0-9_]{2,63}$'),
      CONSTRAINT audit_events_resource_type_valid CHECK (
        resource_type ~ '^[A-Z][A-Z0-9_]{2,31}$'
      ),
      CONSTRAINT audit_events_request_id_valid CHECK (
        request_id IS NULL OR request_id ~ '^[A-Za-z0-9_-]{16,128}$'
      ),
      CONSTRAINT audit_events_outcome_valid CHECK (
        outcome IN ('SUCCESS', 'CONFLICT', 'DENIED')
      ),
      CONSTRAINT audit_events_household_fk
        FOREIGN KEY (household_id) REFERENCES households(id) ON DELETE RESTRICT,
      CONSTRAINT audit_events_actor_household_fk
        FOREIGN KEY (household_id, actor_parent_user_id)
        REFERENCES parent_users(household_id, id) ON DELETE RESTRICT
    );

    CREATE INDEX idempotency_records_lookup_idx
      ON idempotency_records (
        household_id,
        actor_parent_user_id,
        operation,
        idempotency_key
      );
    CREATE INDEX idempotency_reservations_lease_idx
      ON idempotency_reservations (lease_expires_at);
    CREATE INDEX audit_events_household_created_at_idx
      ON audit_events (household_id, created_at DESC, id);
    CREATE INDEX audit_events_resource_lookup_idx
      ON audit_events (household_id, resource_type, resource_id, created_at DESC);

    CREATE FUNCTION reject_audit_event_mutation()
    RETURNS trigger
    LANGUAGE plpgsql
    AS $$
    BEGIN
      RAISE EXCEPTION 'audit_events are append-only';
    END;
    $$;

    CREATE TRIGGER audit_events_append_only
      BEFORE UPDATE OR DELETE ON audit_events
      FOR EACH ROW
      EXECUTE FUNCTION reject_audit_event_mutation();
  `);
};

const down = (pgm) => {
  pgm.sql(`
    DROP TRIGGER audit_events_append_only ON audit_events;
    DROP FUNCTION reject_audit_event_mutation();
    DROP TABLE audit_events;
    DROP TABLE idempotency_reservations;
    DROP TABLE idempotency_records;
  `);
};

module.exports = { up, down };
