export const SCHEMA_SQL = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS object_types (
  id TEXT PRIMARY KEY,
  space_id TEXT NOT NULL,
  name TEXT NOT NULL,
  plural_name TEXT NOT NULL,
  icon TEXT NOT NULL,
  color TEXT NOT NULL,
  description TEXT,
  properties_json TEXT NOT NULL,
  is_system INTEGER DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS space_objects (
  id TEXT PRIMARY KEY,
  space_id TEXT NOT NULL,
  type_id TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  icon TEXT,
  cover_image TEXT,
  properties_json TEXT NOT NULL DEFAULT '{}',
  plain_body TEXT NOT NULL DEFAULT '',
  is_archived INTEGER DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (type_id) REFERENCES object_types(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_objects_type ON space_objects(type_id, is_archived);
CREATE INDEX IF NOT EXISTS idx_objects_updated ON space_objects(updated_at DESC);

CREATE TABLE IF NOT EXISTS object_relations (
  source_object_id TEXT NOT NULL,
  property_id TEXT NOT NULL,
  target_object_id TEXT NOT NULL,
  PRIMARY KEY (source_object_id, property_id, target_object_id),
  FOREIGN KEY (source_object_id) REFERENCES space_objects(id) ON DELETE CASCADE,
  FOREIGN KEY (target_object_id) REFERENCES space_objects(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_relations_target ON object_relations(target_object_id);

CREATE TABLE IF NOT EXISTS collection_views (
  id TEXT PRIMARY KEY,
  type_id TEXT NOT NULL,
  name TEXT NOT NULL,
  layout TEXT NOT NULL,
  config_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (type_id) REFERENCES object_types(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS sync_outbox (
  table_name TEXT NOT NULL,
  record_id TEXT NOT NULL,
  op TEXT NOT NULL,
  payload TEXT,
  updated_at INTEGER NOT NULL,
  base_seq INTEGER NOT NULL,
  PRIMARY KEY (table_name, record_id)
);

CREATE TABLE IF NOT EXISTS sync_record_meta (
  table_name TEXT NOT NULL,
  record_id TEXT NOT NULL,
  server_seq INTEGER NOT NULL,
  content_hash TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (table_name, record_id)
);

CREATE TABLE IF NOT EXISTS deleted_ids (
  table_name TEXT NOT NULL,
  record_id TEXT NOT NULL,
  deleted_at INTEGER NOT NULL,
  PRIMARY KEY (table_name, record_id)
);

CREATE TABLE IF NOT EXISTS sync_state (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`;
