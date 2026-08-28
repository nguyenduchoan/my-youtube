const up = (pgm) => {
  pgm.sql(`
    CREATE TABLE sources (
      id uuid PRIMARY KEY,
      household_id uuid NOT NULL,
      source_type varchar(32) NOT NULL,
      source_identifier varchar(128) NOT NULL,
      submitted_by_parent_user_id uuid NOT NULL,
      created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT sources_source_type_valid CHECK (source_type = 'DIRECT_VIDEO'),
      CONSTRAINT sources_direct_video_identifier_valid CHECK (
        source_identifier ~ '^[A-Za-z0-9_-]{11}$'
      ),
      CONSTRAINT sources_household_fk
        FOREIGN KEY (household_id) REFERENCES households(id) ON DELETE RESTRICT,
      CONSTRAINT sources_parent_household_fk
        FOREIGN KEY (household_id, submitted_by_parent_user_id)
        REFERENCES parent_users(household_id, id) ON DELETE RESTRICT,
      CONSTRAINT sources_household_id_id_unique UNIQUE (household_id, id),
      CONSTRAINT sources_household_identifier_unique UNIQUE (household_id, source_identifier)
    );

    CREATE TABLE videos (
      id uuid PRIMARY KEY,
      youtube_video_id varchar(11) NOT NULL,
      title varchar(200),
      channel_id varchar(255),
      channel_title varchar(200),
      thumbnail_url text,
      duration_seconds integer,
      published_at timestamptz,
      embeddable boolean NOT NULL DEFAULT false,
      playability varchar(16) NOT NULL DEFAULT 'UNKNOWN',
      metadata_checked_at timestamptz,
      metadata_fresh_until timestamptz,
      version integer NOT NULL DEFAULT 0,
      created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT videos_youtube_video_id_valid CHECK (youtube_video_id ~ '^[A-Za-z0-9_-]{11}$'),
      CONSTRAINT videos_title_not_blank CHECK (
        title IS NULL OR char_length(btrim(title)) BETWEEN 1 AND 200
      ),
      CONSTRAINT videos_channel_id_not_blank CHECK (
        channel_id IS NULL OR char_length(btrim(channel_id)) BETWEEN 1 AND 255
      ),
      CONSTRAINT videos_channel_title_not_blank CHECK (
        channel_title IS NULL OR char_length(btrim(channel_title)) BETWEEN 1 AND 200
      ),
      CONSTRAINT videos_thumbnail_url_https CHECK (
        thumbnail_url IS NULL OR thumbnail_url ~ '^https://[^[:space:]]+$'
      ),
      CONSTRAINT videos_duration_seconds_non_negative CHECK (
        duration_seconds IS NULL OR duration_seconds >= 0
      ),
      CONSTRAINT videos_playability_valid CHECK (
        playability IN ('UNKNOWN', 'PLAYABLE', 'UNPLAYABLE')
      ),
      CONSTRAINT videos_metadata_freshness_consistent CHECK (
        (metadata_checked_at IS NULL AND metadata_fresh_until IS NULL)
        OR (
          metadata_checked_at IS NOT NULL
          AND metadata_fresh_until IS NOT NULL
          AND metadata_fresh_until >= metadata_checked_at
        )
      ),
      CONSTRAINT videos_version_non_negative CHECK (version >= 0),
      CONSTRAINT videos_youtube_video_id_unique UNIQUE (youtube_video_id)
    );

    CREATE TABLE source_videos (
      id uuid PRIMARY KEY,
      household_id uuid NOT NULL,
      source_id uuid NOT NULL,
      video_id uuid NOT NULL,
      created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT source_videos_household_fk
        FOREIGN KEY (household_id) REFERENCES households(id) ON DELETE RESTRICT,
      CONSTRAINT source_videos_source_household_fk
        FOREIGN KEY (household_id, source_id)
        REFERENCES sources(household_id, id) ON DELETE RESTRICT,
      CONSTRAINT source_videos_video_fk
        FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE RESTRICT,
      CONSTRAINT source_videos_household_id_id_unique UNIQUE (household_id, id),
      CONSTRAINT source_videos_source_unique UNIQUE (source_id),
      CONSTRAINT source_videos_household_video_unique UNIQUE (household_id, video_id)
    );

    CREATE TABLE video_reviews (
      id uuid PRIMARY KEY,
      household_id uuid NOT NULL,
      source_video_id uuid NOT NULL,
      review_status varchar(16) NOT NULL DEFAULT 'PENDING',
      risk_flags text[] NOT NULL DEFAULT ARRAY[]::text[],
      reviewed_by_parent_user_id uuid,
      reviewed_at timestamptz,
      revoked_at timestamptz,
      revoked_by_parent_user_id uuid,
      revoke_reason varchar(200),
      version integer NOT NULL DEFAULT 0,
      created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT video_reviews_status_valid CHECK (
        review_status IN ('PENDING', 'APPROVED', 'REJECTED')
      ),
      CONSTRAINT video_reviews_version_non_negative CHECK (version >= 0),
      CONSTRAINT video_reviews_risk_flags_valid CHECK (
        risk_flags <@ ARRAY['SHORT_FORM_RISK']::text[]
        AND cardinality(risk_flags) <= 1
      ),
      CONSTRAINT video_reviews_review_fields_consistent CHECK (
        (review_status = 'PENDING' AND reviewed_by_parent_user_id IS NULL AND reviewed_at IS NULL)
        OR (
          review_status IN ('APPROVED', 'REJECTED')
          AND reviewed_by_parent_user_id IS NOT NULL
          AND reviewed_at IS NOT NULL
        )
      ),
      CONSTRAINT video_reviews_revocation_fields_consistent CHECK (
        (revoked_at IS NULL AND revoked_by_parent_user_id IS NULL AND revoke_reason IS NULL)
        OR (
          review_status = 'APPROVED'
          AND revoked_at IS NOT NULL
          AND revoked_by_parent_user_id IS NOT NULL
          AND revoke_reason IS NOT NULL
          AND char_length(btrim(revoke_reason)) BETWEEN 1 AND 200
        )
      ),
      CONSTRAINT video_reviews_household_fk
        FOREIGN KEY (household_id) REFERENCES households(id) ON DELETE RESTRICT,
      CONSTRAINT video_reviews_source_video_household_fk
        FOREIGN KEY (household_id, source_video_id)
        REFERENCES source_videos(household_id, id) ON DELETE RESTRICT,
      CONSTRAINT video_reviews_reviewer_household_fk
        FOREIGN KEY (household_id, reviewed_by_parent_user_id)
        REFERENCES parent_users(household_id, id) ON DELETE RESTRICT,
      CONSTRAINT video_reviews_revoker_household_fk
        FOREIGN KEY (household_id, revoked_by_parent_user_id)
        REFERENCES parent_users(household_id, id) ON DELETE RESTRICT,
      CONSTRAINT video_reviews_household_source_video_unique UNIQUE (household_id, source_video_id)
    );

    CREATE INDEX sources_household_created_at_idx
      ON sources (household_id, created_at DESC, id);
    CREATE INDEX source_videos_household_source_idx
      ON source_videos (household_id, source_id);
    CREATE INDEX source_videos_household_video_idx
      ON source_videos (household_id, video_id);
    CREATE INDEX video_reviews_review_queue_idx
      ON video_reviews (household_id, created_at, id)
      WHERE review_status = 'PENDING' AND revoked_at IS NULL;
    CREATE INDEX video_reviews_child_eligibility_idx
      ON video_reviews (household_id, source_video_id)
      WHERE review_status = 'APPROVED' AND revoked_at IS NULL;
  `);
};

const down = (pgm) => {
  pgm.sql(`
    DROP TABLE video_reviews;
    DROP TABLE source_videos;
    DROP TABLE videos;
    DROP TABLE sources;
  `);
};

module.exports = { up, down };
