package com.cortix.android.data

import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper

class CortixDatabaseHelper(
    context: Context,
    databaseName: String? = DEFAULT_DB_NAME,
) : SQLiteOpenHelper(context, databaseName, null, DATABASE_VERSION) {

    override fun onConfigure(db: SQLiteDatabase) {
        super.onConfigure(db)
        db.setForeignKeyConstraintsEnabled(true)
    }

    override fun onCreate(db: SQLiteDatabase) {
        CREATE_STATEMENTS.forEach(db::execSQL)
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        // Phase 1 schema version 1
    }

    fun resetTables(db: SQLiteDatabase) {
        db.execSQL("DELETE FROM object_relations")
        db.execSQL("DELETE FROM collection_views")
        db.execSQL("DELETE FROM space_objects")
        db.execSQL("DELETE FROM object_types")
    }

    companion object {
        const val DEFAULT_DB_NAME = "cortix_local.db"
        const val DATABASE_VERSION = 1

        private val CREATE_STATEMENTS = listOf(
            """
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
            )
            """.trimIndent(),
            """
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
            )
            """.trimIndent(),
            "CREATE INDEX IF NOT EXISTS idx_objects_type ON space_objects(type_id, is_archived)",
            "CREATE INDEX IF NOT EXISTS idx_objects_updated ON space_objects(updated_at DESC)",
            """
            CREATE TABLE IF NOT EXISTS object_relations (
              source_object_id TEXT NOT NULL,
              property_id TEXT NOT NULL,
              target_object_id TEXT NOT NULL,
              PRIMARY KEY (source_object_id, property_id, target_object_id),
              FOREIGN KEY (source_object_id) REFERENCES space_objects(id) ON DELETE CASCADE,
              FOREIGN KEY (target_object_id) REFERENCES space_objects(id) ON DELETE CASCADE
            )
            """.trimIndent(),
            "CREATE INDEX IF NOT EXISTS idx_relations_target ON object_relations(target_object_id)",
            """
            CREATE TABLE IF NOT EXISTS collection_views (
              id TEXT PRIMARY KEY,
              type_id TEXT NOT NULL,
              name TEXT NOT NULL,
              layout TEXT NOT NULL,
              config_json TEXT NOT NULL,
              FOREIGN KEY (type_id) REFERENCES object_types(id) ON DELETE CASCADE
            )
            """.trimIndent(),
        )
    }
}
