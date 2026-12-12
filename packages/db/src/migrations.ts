import { dbClient, type PersistenceBackend, type SqlStatement } from './client';
import { SCHEMA_SQL } from './schemaSql';
import {
  buildOutboxUpsertStmt,
  getLastPulledSeq,
  notifyLocalMutation,
} from './syncClient';
import {
  DAILY_NOTE_DATE_PROP_ID,
  DAILY_NOTE_MOOD_PROP_ID,
  DAILY_NOTE_TAGS_PROP_ID,
  DAILY_NOTE_TYPE_ID,
  YOUTUBE_CHANNEL_PROP_ID,
  YOUTUBE_DURATION_PROP_ID,
  YOUTUBE_FAVORITE_PROP_ID,
  YOUTUBE_PUBLISHED_PROP_ID,
  YOUTUBE_STATUS_PROP_ID,
  YOUTUBE_TAGS_PROP_ID,
  YOUTUBE_TYPE_ID,
  YOUTUBE_URL_PROP_ID,
  dailyNoteIdForDate,
  formatLocalDateKey,
  generateId,
  type ObjectTypeSchema,
  type PropertySchema,
  type PropertyValue,
  type SelectOption,
  type SpaceObject,
  type SyncCollectionViewRow,
  type SyncDeletedIdRow,
  type SyncObjectTypeRow,
  type SyncSnapshotPayload,
  type SyncSpaceObjectRow,
} from '@cortix/core';

export const DEFAULT_SPACE_ID = 'space_default';

interface CountRow {
  cnt: number;
}

function buildDailyNoteTypeSchema(now: number): ObjectTypeSchema {
  return {
    id: DAILY_NOTE_TYPE_ID,
    spaceId: DEFAULT_SPACE_ID,
    name: 'Daily Note',
    pluralName: 'Daily Notes',
    icon: 'Calendar',
    color: '#D97706',
    description: 'Chronological daily journal entries, tasks, and reflections.',
    isSystem: true,
    createdAt: now,
    updatedAt: now,
    properties: [
      {
        id: DAILY_NOTE_DATE_PROP_ID,
        name: 'Date',
        type: 'date',
        isVisibleInCard: true,
        config: { includeTime: false },
      },
      {
        id: DAILY_NOTE_MOOD_PROP_ID,
        name: 'Mood',
        type: 'select',
        isVisibleInCard: true,
        config: {
          options: [
            { id: 'opt_mood_focused', label: 'Focused', color: 'amber' },
            { id: 'opt_mood_energized', label: 'Energized', color: 'green' },
            { id: 'opt_mood_calm', label: 'Calm', color: 'blue' },
            { id: 'opt_mood_reflective', label: 'Reflective', color: 'purple' },
            { id: 'opt_mood_tired', label: 'Tired', color: 'gray' },
          ],
        },
      },
      {
        id: DAILY_NOTE_TAGS_PROP_ID,
        name: 'Tags',
        type: 'relation',
        isVisibleInCard: true,
        config: {
          targetTypeId: 'type_tag',
          allowMultiple: true,
        },
      },
    ],
  };
}

/**
 * Idempotently ensures the built-in `type_daily_note` system object type exists
 * on both newly seeded workspaces and existing upgraded databases.
 */
async function ensureDailyNoteSystemType(): Promise<void> {
  const existing = await dbClient.query<{ id: string }>(
    'SELECT id FROM object_types WHERE id = ?',
    [DAILY_NOTE_TYPE_ID],
  );
  if (existing.length > 0) return;

  const now = Date.now();
  const dailyType = buildDailyNoteTypeSchema(now);
  const statements: SqlStatement[] = [
    {
      sql: `INSERT OR IGNORE INTO object_types
        (id, space_id, name, plural_name, icon, color, description, properties_json, is_system, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      params: [
        dailyType.id,
        dailyType.spaceId,
        dailyType.name,
        dailyType.pluralName,
        dailyType.icon,
        dailyType.color,
        dailyType.description ?? null,
        JSON.stringify(dailyType.properties),
        dailyType.createdAt,
        dailyType.updatedAt,
      ],
    },
    {
      sql: `INSERT OR IGNORE INTO collection_views (id, type_id, name, layout, config_json, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)`,
      params: [
        'view_daily_note_all',
        DAILY_NOTE_TYPE_ID,
        'All',
        'table',
        JSON.stringify({
          filters: [],
          filterConjunction: 'and',
          sorts: [{ propertyId: DAILY_NOTE_DATE_PROP_ID, direction: 'desc' }],
        }),
        now,
      ],
    },
    {
      sql: `INSERT OR IGNORE INTO collection_views (id, type_id, name, layout, config_json, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)`,
      params: [
        'view_daily_note_cards',
        DAILY_NOTE_TYPE_ID,
        'Cards',
        'gallery',
        JSON.stringify({
          filters: [],
          filterConjunction: 'and',
          sorts: [{ propertyId: DAILY_NOTE_DATE_PROP_ID, direction: 'desc' }],
        }),
        now,
      ],
    },
  ];

  await dbClient.transaction(statements);
}

export const BOOK_COVER_PROPERTY: PropertySchema = {
  id: 'prop_book_cover',
  name: 'Cover',
  type: 'image',
  isVisibleInCard: true,
  config: {},
};

export const BOOK_PDF_PROPERTY: PropertySchema = {
  id: 'prop_book_pdf',
  name: 'PDF',
  type: 'pdf',
  isVisibleInCard: true,
  config: {},
};

/**
 * Pure helper: prepends the built-in Book Cover property when missing.
 * Returns the original array unchanged when the property already exists.
 */
export function withBookCoverProperty(properties: PropertySchema[]): PropertySchema[] {
  if (properties.some((p) => p.id === BOOK_COVER_PROPERTY.id)) return properties;
  return [BOOK_COVER_PROPERTY, ...properties];
}

/**
 * Pure helper: inserts the built-in Book PDF property right after `Cover`
 * (or prepends it if `Cover` is absent) when missing.
 * Returns the original array unchanged when the property already exists.
 */
export function withBookPdfProperty(properties: PropertySchema[]): PropertySchema[] {
  if (properties.some((p) => p.id === BOOK_PDF_PROPERTY.id)) return properties;
  const coverIdx = properties.findIndex((p) => p.id === BOOK_COVER_PROPERTY.id);
  if (coverIdx === -1) {
    return [BOOK_PDF_PROPERTY, ...properties];
  }
  return [
    ...properties.slice(0, coverIdx + 1),
    BOOK_PDF_PROPERTY,
    ...properties.slice(coverIdx + 1),
  ];
}

/**
 * Shared helper to idempotently apply a pure property migration on a built-in
 * object type's `properties_json`.
 */
async function ensureObjectTypeProperties(
  typeId: string,
  transform: (properties: PropertySchema[]) => PropertySchema[],
): Promise<void> {
  const rows = await dbClient.query<{ properties_json: string }>(
    'SELECT properties_json FROM object_types WHERE id = ?',
    [typeId],
  );
  if (rows.length === 0) return;

  let properties: PropertySchema[];
  try {
    const parsed = JSON.parse(rows[0]!.properties_json) as unknown;
    if (!Array.isArray(parsed)) return;
    properties = parsed as PropertySchema[];
  } catch {
    return;
  }

  const next = transform(properties);
  if (next === properties) return;

  await dbClient.exec('UPDATE object_types SET properties_json = ?, updated_at = ? WHERE id = ?', [
    JSON.stringify(next),
    Date.now(),
    typeId,
  ]);
}

/**
 * Builds the built-in `type_youtube` object type schema for YouTube videos,
 * talks, tutorials, and structured watch notes.
 */
export function buildYouTubeTypeSchema(now: number): ObjectTypeSchema {
  return {
    id: YOUTUBE_TYPE_ID,
    spaceId: DEFAULT_SPACE_ID,
    name: 'YouTube',
    pluralName: 'YouTube',
    icon: 'Youtube',
    color: '#DC2626',
    description: 'Curated YouTube videos, talks, tutorials, and study notes.',
    isSystem: false,
    createdAt: now,
    updatedAt: now,
    properties: [
      {
        id: YOUTUBE_URL_PROP_ID,
        name: 'Video URL',
        type: 'url',
        isVisibleInCard: false,
        config: { placeholder: 'https://www.youtube.com/watch?v=...' },
      },
      {
        id: YOUTUBE_CHANNEL_PROP_ID,
        name: 'Channel',
        type: 'text',
        isVisibleInCard: true,
        config: { placeholder: 'e.g. 3Blue1Brown' },
      },
      {
        id: YOUTUBE_STATUS_PROP_ID,
        name: 'Status',
        type: 'select',
        isVisibleInCard: true,
        config: {
          options: [
            { id: 'opt_yt_towatch', label: 'To Watch', color: 'gray' },
            { id: 'opt_yt_watching', label: 'Watching', color: 'amber' },
            { id: 'opt_yt_watched', label: 'Watched', color: 'green' },
          ],
        },
      },
      {
        id: YOUTUBE_DURATION_PROP_ID,
        name: 'Duration',
        type: 'text',
        isVisibleInCard: true,
        config: { placeholder: 'e.g. 18:42' },
      },
      {
        id: YOUTUBE_PUBLISHED_PROP_ID,
        name: 'Published',
        type: 'date',
        isVisibleInCard: false,
        config: { includeTime: false },
      },
      {
        id: YOUTUBE_TAGS_PROP_ID,
        name: 'Tags',
        type: 'relation',
        isVisibleInCard: true,
        config: {
          targetTypeId: 'type_tag',
          allowMultiple: true,
        },
      },
      {
        id: YOUTUBE_FAVORITE_PROP_ID,
        name: 'Favorite',
        type: 'checkbox',
        isVisibleInCard: false,
        config: {},
      },
    ],
  };
}

/**
 * Idempotently ensures the built-in `type_youtube` object type and default
 * views exist on both newly seeded workspaces and existing upgraded databases.
 */
async function ensureYouTubeObjectType(): Promise<void> {
  const existing = await dbClient.query<{ id: string }>(
    'SELECT id FROM object_types WHERE id = ?',
    [YOUTUBE_TYPE_ID],
  );
  if (existing.length > 0) return;

  const now = Date.now();
  const youtubeType = buildYouTubeTypeSchema(now);
  const defaultViewConfig = JSON.stringify({
    filters: [],
    filterConjunction: 'and',
    sorts: [],
  });

  const statements: SqlStatement[] = [
    {
      sql: `INSERT OR IGNORE INTO object_types
        (id, space_id, name, plural_name, icon, color, description, properties_json, is_system, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      params: [
        youtubeType.id,
        youtubeType.spaceId,
        youtubeType.name,
        youtubeType.pluralName,
        youtubeType.icon,
        youtubeType.color,
        youtubeType.description ?? null,
        JSON.stringify(youtubeType.properties),
        youtubeType.createdAt,
        youtubeType.updatedAt,
      ],
    },
    {
      sql: `INSERT OR IGNORE INTO collection_views (id, type_id, name, layout, config_json, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)`,
      params: ['view_youtube_cards', YOUTUBE_TYPE_ID, 'Cards', 'gallery', defaultViewConfig, now],
    },
    {
      sql: `INSERT OR IGNORE INTO collection_views (id, type_id, name, layout, config_json, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)`,
      params: ['view_youtube_all', YOUTUBE_TYPE_ID, 'All', 'table', defaultViewConfig, now],
    },
  ];

  await dbClient.transaction(statements);
}

/**
 * Idempotently ensures the built-in Book `Cover` image property exists on
 * both newly seeded workspaces and existing upgraded databases (mirrors
 * ensureDailyNoteSystemType above).
 */
async function ensureBookCoverProperty(): Promise<void> {
  await ensureObjectTypeProperties('type_book', withBookCoverProperty);
}

/**
 * Idempotently ensures the built-in Book `PDF` attachment property exists on
 * both newly seeded workspaces and existing upgraded databases.
 */
async function ensureBookPdfProperty(): Promise<void> {
  await ensureObjectTypeProperties('type_book', withBookPdfProperty);
}

async function seedTodayWelcomeDailyNote(): Promise<void> {
  const todayKey = formatLocalDateKey(new Date());
  const id = dailyNoteIdForDate(todayKey);
  const existing = await dbClient.query<{ id: string }>(
    'SELECT id FROM space_objects WHERE id = ?',
    [id],
  );
  if (existing.length > 0) return;

  const now = Date.now();
  const body = [
    '## Focus Today',
    '',
    '- [/] Explore Cortix Daily Notes & tri-state tasks',
    '- [ ] Capture a quick thought or paste a screenshot',
    '- [ ] Try Pi AI Assistant (`⌘J`) to summarize your day',
    '',
    '## Notes & Capture',
    '',
    'Welcome to **Daily Notes** — your chronological workspace inside Cortix. Every day is a first-class object linked to your knowledge graph.',
  ].join('\n');

  await dbClient.exec(
    `INSERT OR IGNORE INTO space_objects
      (id, space_id, type_id, title, icon, cover_image, properties_json, plain_body, is_archived, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, NULL, ?, ?, 0, ?, ?)`,
    [
      id,
      DEFAULT_SPACE_ID,
      DAILY_NOTE_TYPE_ID,
      todayKey,
      'Calendar',
      JSON.stringify({
        [DAILY_NOTE_DATE_PROP_ID]: todayKey,
        [DAILY_NOTE_MOOD_PROP_ID]: 'opt_mood_focused',
      }),
      body,
      now,
      now,
    ],
  );
}

async function ensureCollectionViewsUpdatedAtColumn(): Promise<void> {
  const cols = await dbClient.query<{ name: string }>('PRAGMA table_info(collection_views)');
  if (!cols.some((c) => c.name === 'updated_at')) {
    await dbClient.exec(
      'ALTER TABLE collection_views ADD COLUMN updated_at INTEGER NOT NULL DEFAULT 0',
    );
  }
  await dbClient.exec('UPDATE collection_views SET updated_at = ? WHERE updated_at = 0', [
    Date.now(),
  ]);
}

export async function runMigrationsAndSeed(): Promise<{ backend: PersistenceBackend }> {
  const { backend } = await dbClient.init(SCHEMA_SQL);
  await ensureCollectionViewsUpdatedAtColumn();

  const countRows = await dbClient.query<CountRow>(
    'SELECT COUNT(*) AS cnt FROM object_types',
  );
  const existingCount = Number(countRows[0]?.cnt ?? 0);

  if (existingCount === 0) {
    await seedInitialData();
    await ensureDailyNoteSystemType();
    await ensureYouTubeObjectType();
    await ensureBookCoverProperty();
    await ensureBookPdfProperty();
    await seedTodayWelcomeDailyNote();
  } else {
    await ensureDailyNoteSystemType();
    await ensureYouTubeObjectType();
    await ensureBookCoverProperty();
    await ensureBookPdfProperty();
  }

  return { backend };
}

export async function resetWorkspaceData(): Promise<{ backend: PersistenceBackend }> {
  const { backend } = await dbClient.reset(SCHEMA_SQL);
  await ensureCollectionViewsUpdatedAtColumn();
  await seedInitialData();
  await ensureDailyNoteSystemType();
  await ensureYouTubeObjectType();
  await seedTodayWelcomeDailyNote();
  await dbClient.exec(
    `INSERT INTO sync_state (key, value) VALUES ('lastPulledSeq', '0')
     ON CONFLICT(key) DO UPDATE SET value = '0'`,
  );
  return { backend };
}

async function seedInitialData(): Promise<void> {
  const now = Date.now();

  const tagType: ObjectTypeSchema = {
    id: 'type_tag',
    spaceId: DEFAULT_SPACE_ID,
    name: 'Tag',
    pluralName: 'Tags',
    icon: 'Tag',
    color: '#57534E',
    description: 'Cross-cutting labels and topics across your knowledge graph.',
    isSystem: true,
    createdAt: now,
    updatedAt: now,
    properties: [
      {
        id: 'prop_tag_group',
        name: 'Category',
        type: 'select',
        isVisibleInCard: true,
        config: {
          options: [
            { id: 'opt_domain', label: 'Domain', color: 'blue' },
            { id: 'opt_method', label: 'Methodology', color: 'purple' },
            { id: 'opt_status', label: 'Workflow', color: 'amber' },
          ],
        },
      },
      {
        id: 'prop_tag_desc',
        name: 'Summary',
        type: 'text',
        isVisibleInCard: true,
        config: { placeholder: 'What does this tag represent?' },
      },
    ],
  };

  const pageType: ObjectTypeSchema = {
    id: 'type_page',
    spaceId: DEFAULT_SPACE_ID,
    name: 'Page',
    pluralName: 'Pages',
    icon: 'FileText',
    color: '#0EA5E9',
    description: 'Evergreen notes, essays, and structured thoughts.',
    isSystem: false,
    createdAt: now + 1,
    updatedAt: now + 1,
    properties: [
      {
        id: 'prop_page_stage',
        name: 'Maturity',
        type: 'select',
        isVisibleInCard: true,
        config: {
          options: [
            { id: 'opt_seedling', label: 'Seedling', color: 'green' },
            { id: 'opt_budding', label: 'Budding', color: 'amber' },
            { id: 'opt_evergreen', label: 'Evergreen', color: 'purple' },
          ],
        },
      },
      {
        id: 'prop_page_tags',
        name: 'Tags',
        type: 'relation',
        isVisibleInCard: true,
        config: {
          targetTypeId: 'type_tag',
          allowMultiple: true,
        },
      },
      {
        id: 'prop_page_pinned',
        name: 'Pinned',
        type: 'checkbox',
        isVisibleInCard: false,
        config: {},
      },
    ],
  };

  const personType: ObjectTypeSchema = {
    id: 'type_person',
    spaceId: DEFAULT_SPACE_ID,
    name: 'Person',
    pluralName: 'People',
    icon: 'User',
    color: '#8B5CF6',
    description: 'Authors, researchers, thinkers, and collaborators.',
    isSystem: false,
    createdAt: now + 2,
    updatedAt: now + 2,
    properties: [
      {
        id: 'prop_person_role',
        name: 'Role',
        type: 'text',
        isVisibleInCard: true,
        config: { placeholder: 'e.g. Systems Thinker' },
      },
      {
        id: 'prop_person_field',
        name: 'Disciplines',
        type: 'multi_select',
        isVisibleInCard: true,
        config: {
          options: [
            { id: 'opt_systems', label: 'Systems', color: 'blue' },
            { id: 'opt_design', label: 'Tools for Thought', color: 'purple' },
            { id: 'opt_fiction', label: 'Literature', color: 'pink' },
            { id: 'opt_science', label: 'Science', color: 'green' },
          ],
        },
      },
      {
        id: 'prop_person_active',
        name: 'Follow',
        type: 'checkbox',
        isVisibleInCard: false,
        config: {},
      },
    ],
  };

  const bookType: ObjectTypeSchema = {
    id: 'type_book',
    spaceId: DEFAULT_SPACE_ID,
    name: 'Book',
    pluralName: 'Books',
    icon: 'BookOpen',
    color: '#D97706',
    description: 'Reading list, structured highlights, and author links.',
    isSystem: false,
    createdAt: now + 3,
    updatedAt: now + 3,
    properties: [
      {
        id: 'prop_book_cover',
        name: 'Cover',
        type: 'image',
        isVisibleInCard: true,
        config: {},
      },
      {
        id: 'prop_book_pdf',
        name: 'PDF',
        type: 'pdf',
        isVisibleInCard: true,
        config: {},
      },
      {
        id: 'prop_book_author',
        name: 'Author',
        type: 'relation',
        isVisibleInCard: true,
        config: {
          targetTypeId: 'type_person',
          allowMultiple: true,
        },
      },
      {
        id: 'prop_book_status',
        name: 'Status',
        type: 'select',
        isVisibleInCard: true,
        config: {
          options: [
            { id: 'opt_want', label: 'Want to Read', color: 'gray' },
            { id: 'opt_reading', label: 'Reading', color: 'amber' },
            { id: 'opt_finished', label: 'Finished', color: 'green' },
          ],
        },
      },
      {
        id: 'prop_book_rating',
        name: 'Rating',
        type: 'number',
        isVisibleInCard: true,
        config: { format: 'decimal', precision: 1 },
      },
      {
        id: 'prop_book_pubdate',
        name: 'Published',
        type: 'date',
        isVisibleInCard: false,
        config: { includeTime: false },
      },
      {
        id: 'prop_book_topics',
        name: 'Topics',
        type: 'multi_select',
        isVisibleInCard: true,
        config: {
          options: [
            { id: 'opt_topic_pkm', label: 'PKM', color: 'blue' },
            { id: 'opt_topic_sys', label: 'Systems Thinking', color: 'purple' },
            { id: 'opt_topic_craft', label: 'Craft', color: 'orange' },
            { id: 'opt_topic_scifi', label: 'Sci-Fi', color: 'pink' },
          ],
        },
      },
      {
        id: 'prop_book_favorite',
        name: 'Favorite',
        type: 'checkbox',
        isVisibleInCard: false,
        config: {},
      },
    ],
  };

  const youtubeType = buildYouTubeTypeSchema(now + 4);
  const types = [tagType, pageType, personType, bookType, youtubeType];

  const seedObjects: SpaceObject[] = [
    // Tags
    {
      id: 'obj_tag_1',
      spaceId: DEFAULT_SPACE_ID,
      typeId: 'type_tag',
      title: 'Object-Oriented PKM',
      icon: '🏷️',
      properties: {
        prop_tag_group: 'opt_method',
        prop_tag_desc: 'Organizing notes as typed entities with typed relations.',
      },
      plainBody: 'Core architectural paradigm behind Cortix and Capacities.',
      isArchived: false,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'obj_tag_2',
      spaceId: DEFAULT_SPACE_ID,
      typeId: 'type_tag',
      title: 'Systems Thinking',
      icon: '🕸️',
      properties: {
        prop_tag_group: 'opt_domain',
        prop_tag_desc: 'Feedback loops, leverage points, and emergent behavior.',
      },
      plainBody: '',
      isArchived: false,
      createdAt: now + 1,
      updatedAt: now + 1,
    },
    {
      id: 'obj_tag_cambridge',
      spaceId: DEFAULT_SPACE_ID,
      typeId: 'type_tag',
      title: 'Cambridge English for Schools',
      icon: '🎓',
      properties: {
        prop_tag_group: 'opt_domain',
        prop_tag_desc: 'CEFR Pre A1–B2 school-age English teaching curriculum, lesson plans & exam prep.',
      },
      plainBody:
        '剑桥校园版英语测评与教学体系（Young Learners → A2 Key → B1 Preliminary → B2 First for Schools）。',
      isArchived: false,
      createdAt: now + 2,
      updatedAt: now + 2,
    },
    // Pages
    {
      id: 'obj_page_welcome',
      spaceId: DEFAULT_SPACE_ID,
      typeId: 'type_page',
      title: 'Welcome to Cortix — Everything is an Object',
      icon: '✨',
      properties: {
        prop_page_stage: 'opt_evergreen',
        prop_page_tags: ['obj_tag_1'],
        prop_page_pinned: true,
      },
      plainBody:
        '# Welcome to Cortix\n\nIn Cortix, every note is a typed Object instead of a loose file in folders.\n\n- Define custom Object Types (Books, Authors, Projects, Ideas)\n- Attach 8 rich Property Types including URLs and cross-type Relations\n- Switch seamlessly between Table and Gallery views with SQLite-backed Filter & Sort\n- Write structured notes in the WYSIWYG Markdown editor (type `/` for blocks)\n- Inspect **Referenced By** backlinks on any object detail panel.',
      isArchived: false,
      createdAt: now + 3,
      updatedAt: now + 3,
    },
    {
      id: 'obj_page_evergreen',
      spaceId: DEFAULT_SPACE_ID,
      typeId: 'type_page',
      title: 'Why Typed Relations Beat Flat Folders',
      icon: '📄',
      properties: {
        prop_page_stage: 'opt_budding',
        prop_page_tags: ['obj_tag_1', 'obj_tag_2'],
        prop_page_pinned: false,
      },
      plainBody:
        'Folders force a single hierarchy. Typed relations let a Book connect to an Author, a Topic, and a Project simultaneously—while surfacing automatic Referenced By links.',
      isArchived: false,
      createdAt: now + 4,
      updatedAt: now + 4,
    },
    {
      id: 'obj_page_cambridge_roadmap',
      spaceId: DEFAULT_SPACE_ID,
      typeId: 'type_page',
      title: 'Cambridge English for Schools 教学总路线图（Pre A1 → B2）',
      icon: '🗺️',
      coverImage: 'linear-gradient(135deg, #e0f2fe 0%, #bae6fd 100%)',
      properties: {
        prop_page_stage: 'opt_evergreen',
        prop_page_tags: ['obj_tag_cambridge'],
        prop_page_pinned: true,
      },
      plainBody: [
        '# Cambridge English for Schools 教学总路线图',
        '',
        '> **核心教学原则**：以 **CEFR（欧洲语言共同参考框架）** 能力为纲，先用真实校园话题建立听说读写综合语用能力，再通过真题策略与评分标准实现“以考促学”，避免纯刷题导致输出僵化。',
        '',
        '## 一、全阶段进阶矩阵（Pre A1 → B2）',
        '',
        '| 阶段 / 级别 | CEFR | 剑桥量表分数 | 建议累计指导学时 | 核心教学目标 | 推荐主教材参考 |',
        '| --- | --- | --- | --- | --- | --- |',
        '| **Pre A1 Starters** | `Pre A1` | 盾牌 1–5 | 90–100 小时 | 自然拼读、基础高频词、简单句型与课堂指令理解 | Kid\'s Box / Power Up 1 |',
        '| **A1 Movers** | `A1` | 盾牌 1–5 | 175–200 小时 | 过去式与比较级入门、看图讲简单故事、短篇阅读 | Power Up 2–3 / Fun for Movers |',
        '| **A2 Flyers** | `A2` | 盾牌 1–5 | 250–300 小时 | 完整基础时态、连贯叙事、向中学学术语篇过渡 | Power Up 4 / Fun for Flyers |',
        '| **A2 Key for Schools (KET)** | `A2` | 120–139（卓越 140+） | 300–350 小时 | 日常校园沟通、便条/邮件/看图故事写作、基础同义替换 | Prepare Level 2–3 / Compact Key |',
        '| **B1 Preliminary for Schools (PET)** | `B1` | 140–159（卓越 160+） | 450–500 小时 | 观点表达、100 词邮件与文章/故事写作、推理型阅读 | Prepare Level 4–5 / Complete Preliminary |',
        '| **B2 First for Schools (FCE)** | `B2` | 160–179（卓越 180+） | 650–750 小时 | 学术议论文、语篇逻辑与语用转换（Use of English）、深度讨论 | Prepare Level 6–7 / Complete First for Schools |',
        '',
        '## 二、四阶段教学里程碑',
        '',
        '### 阶段 1：启蒙与基础夯实（Pre A1 → A2 Flyers）',
        '- **语音与词汇**：完成 Phonics 拼读闭环，建立按主题分类的视觉词库（家庭、校园、自然、科技、兴趣）。',
        '- **听说先行**：每节课保留至少 35% 的配对互动与 TPR/情景角色扮演，培养整句输出习惯。',
        '- **读写过渡**：从抄写句子过渡到 20–35 词的看图连贯叙事，养成检查主谓一致与标点的习惯。',
        '',
        '### 阶段 2：实用沟通突破（A2 Key for Schools / KET）',
        '- 掌握 **一般现在/过去/将来、现在进行、现在完成** 五大核心时态及常见情态动词。',
        '- 建立 **Paraphrasing（同义替换）** 意识：题干词 ≠ 原文词，训练学生定位信息而非逐字翻译。',
        '- 写作稳定达到 35 词以上，完整覆盖 3 个提示要点（Content points）。',
        '',
        '### 阶段 3：独立语用跃迁（B1 Preliminary for Schools / PET）',
        '- 从“描述事实”升级为“表达观点、理由与感受”，熟练使用 `although`、`however`、`because of` 等衔接词。',
        '- 强化 **听力干扰项识别**：先说后改（self-correction）与时间/价格限定条件是高频考点。',
        '- 写作达到约 100 词，开始区分 Email、Article、Story 的语体（Register）差异。',
        '',
        '### 阶段 4：准学术与批判性表达（B2 First for Schools / FCE）',
        '- 重点攻克 **Reading & Use of English（Parts 1–7）**：固定搭配、构词法、同义句转换与段落还原。',
        '- 写作掌握 140–190 词的 **Compulsory Essay**（双观点论证 + 自拟第三论点）及多体裁选写。',
        '- 口语 Part 3–4 实现“倾听同伴 → 承接观点 → 礼貌反驳 → 达成共识”的自然协作互动。',
        '',
        '## 三、标准学期排课节奏（16 周循环模型）',
        '',
        '1. **第 1–4 周（Diagnostic & Core Input）**：前测摸底 + 核心主题词汇与语法框架搭建。',
        '2. **第 5–10 周（Skill Deepening）**：按“阅读/语法 → 写作精批 → 听力精听 → 口语模考”双周闭环推进。',
        '3. **第 11–14 周（Exam Strategy & Timed Practice）**：分题型限时训练 + 错题归因表复盘。',
        '4. **第 15–16 周（Full Mock & Individual Feedback）**：全真机考/纸笔模考 + 1v1 写作与口语评分诊断。',
        '',
        '## 四、开班与升阶检查清单',
        '',
        '- [x] 完成入学分级测评（含 3 分钟口语访谈与短写作样本）',
        '- [x] 依据 CEFR 目标级别选定主教材与配套练习册',
        '- [ ] 为每位学生建立个人高频错词本与同义替换卡片库',
        '- [ ] 安排第 8 周中期阶段测与家长反馈报告',
        '- [ ] 考前 4 周完成 2 套完整官方真题限时模拟',
        '',
        '---',
        '',
        '### 官方参考资源',
        '- [Cambridge English Qualifications for Schools 官方总览](https://www.cambridgeenglish.org/exams-and-tests/qualifications/schools/)',
        '- [A2 Key for Schools 官方介绍](https://www.cambridgeenglish.org/exams-and-tests/key-for-schools/)',
        '- [B1 Preliminary for Schools 官方介绍](https://www.cambridgeenglish.org/exams-and-tests/preliminary-for-schools/)',
        '- [B2 First for Schools 官方介绍](https://www.cambridgeenglish.org/exams-and-tests/first-for-schools/)',
      ].join('\n'),
      isArchived: false,
      createdAt: now + 5,
      updatedAt: now + 5,
    },
    {
      id: 'obj_page_cambridge_ket_pet_guide',
      spaceId: DEFAULT_SPACE_ID,
      typeId: 'type_page',
      title: 'A2 Key (KET) & B1 Preliminary (PET) for Schools 实战教学教程',
      icon: '📘',
      coverImage: 'linear-gradient(135deg, #fef3c7 0%, #fde68a 100%)',
      properties: {
        prop_page_stage: 'opt_evergreen',
        prop_page_tags: ['obj_tag_cambridge'],
        prop_page_pinned: false,
      },
      plainBody: [
        '# A2 Key (KET) & B1 Preliminary (PET) for Schools 实战教学教程',
        '',
        '本教程适用于面向青少年的 **KET（A2）** 与 **PET（B1）** 常规班及考前冲刺班，重点解决“词汇会背但阅读做错、写作字数够但拿不到高分、口语一问一答不展开”三大痛点。',
        '',
        '## 一、试卷结构与课时权重对照',
        '',
        '| 科目 | A2 Key for Schools (KET) | B1 Preliminary for Schools (PET) | 建议课堂投入占比 |',
        '| --- | --- | --- | --- |',
        '| **Reading** | 与 Writing 合并 60 分钟（Parts 1–5） | 45 分钟（Parts 1–6，含段落匹配与还原） | 30% |',
        '| **Writing** | Parts 6–7（25+ 词邮件 + 35+ 词看图故事） | 45 分钟（Part 1 必写 100 词邮件 + Part 2 Article/Story） | 25% |',
        '| **Listening** | 约 30 分钟（5 Parts，每段播放两遍） | 约 30 分钟（4 Parts，每段播放两遍） | 20% |',
        '| **Speaking** | 8–10 分钟双人考（个人问答 + 图片讨论） | 12–17 分钟双人考（问答 + 独白描述 + 协作决策 + 延伸讨论） | 25% |',
        '',
        '## 二、四项技能核心教法',
        '',
        '### 1. Reading：三步定位法（Skim → Keyword → Paraphrase）',
        '1. **先读题干划限定词**：圈出人物、时间、否定词（`not` / `only` / `except`）和情绪词。',
        '2. **扫读找同义替换**：引导学生制作“题干词 ↔ 原文词”对照表（如 `free` ↔ `no charge`、`crowded` ↔ `too many people`）。',
        '3. **PET Part 4（选句还原）专项**：训练识别 **指代链**（`this / they / there`）、**时间顺序** 与 **转折逻辑**。',
        '',
        '### 2. Writing：按官方 4 维评分标准精批',
        '> 剑桥写作四大评分维度：**Content（要点完整）**、**Communicative Achievement（交际语体恰当）**、**Organisation（段落与连接词）**、**Language（词汇语法准确度与多样性）**。',
        '',
        '推荐课堂使用的 **PET Email 审题自查模板**：',
        '',
        '```text',
        'Greeting:   Hi [Name], / Dear [Name],',
        'Opening:    Great to hear from you! + 回应第一条提示',
        'Body 1–2:   逐一回应题目中的 4 个批注（说明理由 / 给出具体建议）',
        'Closing:    Write back soon! / See you next week!',
        'Sign-off:   Best wishes, / Love, + [Your Name]',
        '```',
        '',
        '### 3. Listening：精听三遍法',
        '- **第一遍（模拟实战）**：完整听两遍作答，标记犹豫题号。',
        '- **第二遍（抓干扰项）**：对照原文文本，用荧光笔标出“看似正确但被否定”的干扰信息。',
        '- **第三遍（跟读 Shadowing）**：挑选 30 秒地道对话跟读，重点模仿连读、弱读与重音停顿。',
        '',
        '### 4. Speaking：从“短答”到“展开 3 步公式”',
        '- **A-R-E 展开法**：`Answer（直接回答）` + `Reason（原因）` + `Example（例子/补充细节）`。',
        '- **PET Part 3 协作句型库**：',
        '  - 发起建议：`What do you think about...?` / `Shall we start with...?`',
        '  - 回应同伴：`That\'s a good point, because...` / `I see what you mean, although...`',
        '  - 收束决策：`So, shall we agree that ... is the best choice?`',
        '',
        '## 三、单节 60 分钟标准课堂流程（PPP + Task）',
        '',
        '1. **Warm-up（8 min）**：用上节高频词汇玩 2 分钟快问快答或看图猜词。',
        '2. **Presentation（12 min）**：语境导入目标语法/题型策略，学生自主归纳规律。',
        '3. **Guided Practice（18 min）**：小组限时完成真题节选 + 同伴互查同义替换依据。',
        '4. **Communicative Production（15 min）**：围绕同主题完成口语配对任务或微写作。',
        '5. **Wrap-up & Homework（7 min）**：复盘 3 个核心 Takeaway，布置可量化的课后任务。',
        '',
        '## 四、课前备课检查表',
        '',
        '- [x] 准备好本单元同义替换对照表与音频时间戳',
        '- [ ] 准备 1 篇高分范文 + 1 篇典型病句样本用于课堂对比批改',
        '- [ ] 为口语 Part 2/3 打印或投屏清晰配图任务卡',
        '- [ ] 预留 5 分钟给学生记录本节错题归因',
      ].join('\n'),
      isArchived: false,
      createdAt: now + 6,
      updatedAt: now + 6,
    },
    {
      id: 'obj_page_cambridge_fce_guide',
      spaceId: DEFAULT_SPACE_ID,
      typeId: 'type_page',
      title: 'B2 First for Schools (FCE) 高分读写与口语进阶教程',
      icon: '🏆',
      coverImage: 'linear-gradient(135deg, #ede9fe 0%, #ddd6fe 100%)',
      properties: {
        prop_page_stage: 'opt_budding',
        prop_page_tags: ['obj_tag_cambridge'],
        prop_page_pinned: false,
      },
      plainBody: [
        '# B2 First for Schools (FCE) 高分读写与口语进阶教程',
        '',
        'B2 First for Schools 对应 **CEFR B2（中高级）**，是连接基础英语与学术英语（如 IELTS / C1 Advanced）的关键跳板。本教程聚焦提分最明显的三大模块：**Use of English**、**Writing** 与 **Speaking 深度互动**。',
        '',
        '## 一、Reading & Use of English（75 分钟）攻坚地图',
        '',
        '| Part | 题型 | 核心考查点 | 教学训练抓手 |',
        '| --- | --- | --- | --- |',
        '| **Part 1** | 多项选择完形 | 固定搭配（Collocations）、短语动词、近义词辨析 | 按主题建立动词/介词搭配本（如 `make a decision`、`take advantage of`） |',
        '| **Part 2** | 开放式填空 | 冠词、介词、连词、关系代词、助动词 | 训练“先判词性、再看从句逻辑与固定结构” |',
        '| **Part 3** | 构词法填空 | 词根词缀、否定前缀、副词与名词转化 | 整理高频词族表（`succeed / success / successful / unsuccessfully`） |',
        '| **Part 4** | 关键词同义转换 | 被动语态、虚拟语气、间接引语、倒装、比较级 | 每句拆成“前半 1 分 + 后半 1 分”，强制核对字数限制（2–5 words） |',
        '| **Parts 5–7** | 深度阅读 | 作者态度、隐含推理、段落结构、细节定位 | 精读长难句主干，区分事实陈述与作者观点 |',
        '',
        '## 二、Writing 高分结构（80 分钟，每篇 140–190 词）',
        '',
        '### Part 1：Compulsory Essay 四段黄金框架',
        '1. **Introduction**：改写题目背景 + 明确过渡（不要照抄原题句子）。',
        '2. **Body Paragraph 1 & 2**：分别展开题目给出的 2 个提示点，每段遵循 `Topic Sentence → Explanation → Concrete Example`。',
        '3. **Body Paragraph 3（Your own idea）**：自拟第三个高价值维度（常见万能视角：心理健康、长期技能、公平性、环境影响）。',
        '4. **Conclusion**：综合权衡并亮明个人立场，避免引入全新论点。',
        '',
        '### Part 2 选写体裁语体速查',
        '- **Article**：标题吸睛 + 读者互动反问（`Have you ever wondered...?`），语气生动自然。',
        '- **Review**：背景简介 + 优点与小不足平衡评价 + 明确推荐人群（`I would highly recommend this to...`）。',
        '- **Story**：严格衔接题干给定首句，包含时间推进、冲突转折与画面感细节。',
        '- **Email / Letter**：根据收件人严格区分正式（`Dear Sir or Madam`）与半正式/非正式语气。',
        '',
        '## 三、Speaking 高阶表达升级对照',
        '',
        '> 考官在 B2 阶段最看重 **Interactive Communication（自然互动）** 与 **Discourse Management（连贯论证）**，而非背诵生僻大词。',
        '',
        '- **对比照片（Part 2，1 分钟独白）**：不要逐张描述，要全程用对比结构串联：`Whereas the first photo shows..., the second one highlights...` / `Both situations involve..., yet...`',
        '- **观点升维（Part 3–4）**：',
        '  - 委婉提出异议：`I see where you\'re coming from, though I\'d argue that...`',
        '  - 争取思考时间：`That\'s a fascinating question—off the top of my head, I\'d say...`',
        '  - 推动共识：`Taking everything into account, would you agree that...?`',
        '',
        '## 四、作文批改反馈模板（可直接复制到学生档案）',
        '',
        '```markdown',
        '### Writing Feedback — [Student Name]',
        '- Content: 4/5 (覆盖两个指定论点，第三论点可再补充具体校园例子)',
        '- Communicative Achievement: 4/5 (议论文语体恰当，建议减少口语缩写)',
        '- Organisation: 4/5 (段落清晰，可用 Furthermore / On the other hand 丰富衔接)',
        '- Language: 3.5/5 (尝试加入 1–2 处非限制性定语从句或条件句)',
        '- Next Revision Target: 重写第 3 段并替换 3 处重复词汇',
        '```',
        '',
        '## 五、考前冲刺复盘清单',
        '',
        '- [x] 完成近 3 套官方 FCE for Schools 真题并统计各 Part 正确率',
        '- [ ] 将 Part 4 错题按语法考点分类重做（正确率目标 ≥ 75%）',
        '- [ ] 形成自己的 4 类 Part 2 体裁常用开头与结尾句型库',
        '- [ ] 完成至少 2 次完整录音口语模拟并回听修正卡顿与时态滑坡',
      ].join('\n'),
      isArchived: false,
      createdAt: now + 7,
      updatedAt: now + 7,
    },
    // People
    {
      id: 'obj_person_donella',
      spaceId: DEFAULT_SPACE_ID,
      typeId: 'type_person',
      title: 'Donella Meadows',
      icon: '👤',
      properties: {
        prop_person_role: 'Environmental Scientist & Systems Thinker',
        prop_person_field: ['opt_systems', 'opt_science'],
        prop_person_active: true,
      },
      plainBody: 'Lead author of Limits to Growth and Thinking in Systems.',
      isArchived: false,
      createdAt: now + 8,
      updatedAt: now + 8,
    },
    {
      id: 'obj_person_andy',
      spaceId: DEFAULT_SPACE_ID,
      typeId: 'type_person',
      title: 'Andy Matuschak',
      icon: '👤',
      properties: {
        prop_person_role: 'Independent Researcher (Tools for Thought)',
        prop_person_field: ['opt_design'],
        prop_person_active: true,
      },
      plainBody: 'Known for Evergreen Notes, Quantum Country, and Orbit.',
      isArchived: false,
      createdAt: now + 9,
      updatedAt: now + 9,
    },
    {
      id: 'obj_person_leguin',
      spaceId: DEFAULT_SPACE_ID,
      typeId: 'type_person',
      title: 'Ursula K. Le Guin',
      icon: '👤',
      properties: {
        prop_person_role: 'Novelist & Essayist',
        prop_person_field: ['opt_fiction'],
        prop_person_active: false,
      },
      plainBody: 'Author of The Dispossessed and The Left Hand of Darkness.',
      isArchived: false,
      createdAt: now + 10,
      updatedAt: now + 10,
    },
    // Books
    {
      id: 'obj_book_systems',
      spaceId: DEFAULT_SPACE_ID,
      typeId: 'type_book',
      title: 'Thinking in Systems: A Primer',
      icon: '📚',
      coverImage: 'linear-gradient(135deg, #fef3c7 0%, #fde68a 100%)',
      properties: {
        prop_book_author: ['obj_person_donella'],
        prop_book_status: 'opt_finished',
        prop_book_rating: 4.9,
        prop_book_pubdate: '2008-12-03',
        prop_book_topics: ['opt_topic_sys'],
        prop_book_favorite: true,
      },
      plainBody:
        'Stocks, flows, feedback loops, and the 12 leverage points to intervene in a system.',
      isArchived: false,
      createdAt: now + 11,
      updatedAt: now + 11,
    },
    {
      id: 'obj_book_dispossessed',
      spaceId: DEFAULT_SPACE_ID,
      typeId: 'type_book',
      title: 'The Dispossessed',
      icon: '📚',
      coverImage: 'linear-gradient(135deg, #ede9fe 0%, #ddd6fe 100%)',
      properties: {
        prop_book_author: ['obj_person_leguin'],
        prop_book_status: 'opt_reading',
        prop_book_rating: 4.8,
        prop_book_pubdate: '1974-05-01',
        prop_book_topics: ['opt_topic_scifi', 'opt_topic_craft'],
        prop_book_favorite: true,
      },
      plainBody: 'An ambiguous utopia exploring time, freedom, and reciprocity.',
      isArchived: false,
      createdAt: now + 12,
      updatedAt: now + 12,
    },
    {
      id: 'obj_book_notes',
      spaceId: DEFAULT_SPACE_ID,
      typeId: 'type_book',
      title: 'How to Take Smart Notes',
      icon: '📚',
      coverImage: 'linear-gradient(135deg, #e0f2fe 0%, #bae6fd 100%)',
      properties: {
        prop_book_author: ['obj_person_andy'],
        prop_book_status: 'opt_reading',
        prop_book_rating: 4.3,
        prop_book_pubdate: '2017-02-25',
        prop_book_topics: ['opt_topic_pkm'],
        prop_book_favorite: false,
      },
      plainBody: 'Slip-box methodology applied to cumulative writing and insight.',
      isArchived: false,
      createdAt: now + 13,
      updatedAt: now + 13,
    },
    {
      id: 'obj_book_steering',
      spaceId: DEFAULT_SPACE_ID,
      typeId: 'type_book',
      title: 'Steering the Craft',
      icon: '📚',
      coverImage: 'linear-gradient(135deg, #fce7f3 0%, #fbcfe8 100%)',
      properties: {
        prop_book_author: ['obj_person_leguin'],
        prop_book_status: 'opt_want',
        prop_book_rating: 4.5,
        prop_book_pubdate: '2015-09-01',
        prop_book_topics: ['opt_topic_craft'],
        prop_book_favorite: false,
      },
      plainBody: 'A twenty-first-century guide to sailing the sea of story.',
      isArchived: false,
      createdAt: now + 14,
      updatedAt: now + 14,
    },
    // YouTube videos
    {
      id: 'obj_youtube_nn',
      spaceId: DEFAULT_SPACE_ID,
      typeId: YOUTUBE_TYPE_ID,
      title: 'But what is a neural network? | Deep learning chapter 1',
      icon: 'Youtube',
      properties: {
        [YOUTUBE_URL_PROP_ID]: 'https://www.youtube.com/watch?v=aircAruvnKk',
        [YOUTUBE_CHANNEL_PROP_ID]: '3Blue1Brown',
        [YOUTUBE_STATUS_PROP_ID]: 'opt_yt_watched',
        [YOUTUBE_DURATION_PROP_ID]: '19:13',
        [YOUTUBE_PUBLISHED_PROP_ID]: '2017-10-05',
        [YOUTUBE_TAGS_PROP_ID]: ['obj_tag_2'],
        [YOUTUBE_FAVORITE_PROP_ID]: true,
      },
      plainBody: [
        '## Key Takeaways',
        '',
        '- A neuron holds an activation in `[0, 1]`; weights and biases define how one layer influences the next.',
        '- Hidden layers learn intermediate edge and sub-pattern detectors before the final digit classification.',
      ].join('\n'),
      isArchived: false,
      createdAt: now + 15,
      updatedAt: now + 15,
    },
    {
      id: 'obj_youtube_inventing',
      spaceId: DEFAULT_SPACE_ID,
      typeId: YOUTUBE_TYPE_ID,
      title: 'Bret Victor — Inventing on Principle',
      icon: 'Youtube',
      properties: {
        [YOUTUBE_URL_PROP_ID]: 'https://www.youtube.com/watch?v=PUv66718DII',
        [YOUTUBE_CHANNEL_PROP_ID]: 'CUSEC',
        [YOUTUBE_STATUS_PROP_ID]: 'opt_yt_towatch',
        [YOUTUBE_DURATION_PROP_ID]: '54:20',
        [YOUTUBE_PUBLISHED_PROP_ID]: '2012-02-01',
        [YOUTUBE_TAGS_PROP_ID]: ['obj_tag_1'],
        [YOUTUBE_FAVORITE_PROP_ID]: true,
      },
      plainBody: [
        '## Watch Focus',
        '',
        '- Creators need an immediate connection to what they are making.',
        '- Live feedback loops turn abstract manipulation into direct insight.',
      ].join('\n'),
      isArchived: false,
      createdAt: now + 16,
      updatedAt: now + 16,
    },
  ];

  const statements: SqlStatement[] = [];
  const defaultViewConfig = JSON.stringify({
    filters: [],
    filterConjunction: 'and',
    sorts: [],
  });

  for (const t of types) {
    statements.push({
      sql: `INSERT INTO object_types
        (id, space_id, name, plural_name, icon, color, description, properties_json, is_system, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [
        t.id,
        t.spaceId,
        t.name,
        t.pluralName,
        t.icon,
        t.color,
        t.description ?? null,
        JSON.stringify(t.properties),
        t.isSystem ? 1 : 0,
        t.createdAt,
        t.updatedAt,
      ],
    });
    if (t.id === YOUTUBE_TYPE_ID) {
      statements.push({
        sql: 'INSERT INTO collection_views (id, type_id, name, layout, config_json, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
        params: ['view_youtube_cards', t.id, 'Cards', 'gallery', defaultViewConfig, t.updatedAt],
      });
      statements.push({
        sql: 'INSERT INTO collection_views (id, type_id, name, layout, config_json, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
        params: ['view_youtube_all', t.id, 'All', 'table', defaultViewConfig, t.updatedAt],
      });
    } else {
      const slug = t.id.replace(/^type_/, '');
      statements.push({
        sql: 'INSERT INTO collection_views (id, type_id, name, layout, config_json, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
        params: [`view_${slug}_all`, t.id, 'All', 'table', defaultViewConfig, t.updatedAt],
      });
      statements.push({
        sql: 'INSERT INTO collection_views (id, type_id, name, layout, config_json, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
        params: [`view_${slug}_cards`, t.id, 'Cards', 'gallery', defaultViewConfig, t.updatedAt],
      });
    }
  }

  for (const o of seedObjects) {
    statements.push({
      sql: `INSERT INTO space_objects
        (id, space_id, type_id, title, icon, cover_image, properties_json, plain_body, is_archived, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      params: [
        o.id,
        o.spaceId,
        o.typeId,
        o.title,
        o.icon ?? null,
        o.coverImage ?? null,
        JSON.stringify(o.properties),
        o.plainBody,
        o.createdAt,
        o.updatedAt,
      ],
    });
  }

  // Insert object_relations for seeded objects
  const relationEdges: [string, string, string][] = [
    ['obj_page_welcome', 'prop_page_tags', 'obj_tag_1'],
    ['obj_page_evergreen', 'prop_page_tags', 'obj_tag_1'],
    ['obj_page_evergreen', 'prop_page_tags', 'obj_tag_2'],
    ['obj_page_cambridge_roadmap', 'prop_page_tags', 'obj_tag_cambridge'],
    ['obj_page_cambridge_ket_pet_guide', 'prop_page_tags', 'obj_tag_cambridge'],
    ['obj_page_cambridge_fce_guide', 'prop_page_tags', 'obj_tag_cambridge'],
    ['obj_book_systems', 'prop_book_author', 'obj_person_donella'],
    ['obj_book_dispossessed', 'prop_book_author', 'obj_person_leguin'],
    ['obj_book_notes', 'prop_book_author', 'obj_person_andy'],
    ['obj_book_steering', 'prop_book_author', 'obj_person_leguin'],
    ['obj_youtube_nn', YOUTUBE_TAGS_PROP_ID, 'obj_tag_2'],
    ['obj_youtube_inventing', YOUTUBE_TAGS_PROP_ID, 'obj_tag_1'],
  ];

  for (const [src, propId, target] of relationEdges) {
    statements.push({
      sql: 'INSERT OR IGNORE INTO object_relations (source_object_id, property_id, target_object_id) VALUES (?, ?, ?)',
      params: [src, propId, target],
    });
  }

  await dbClient.transaction(statements);
}

/**
 * Generates and inserts N mock objects for the given ObjectTypeSchema in a single transaction
 * for performance benchmarking (1,000+ rows).
 */
export async function seedMockObjects(
  schema: ObjectTypeSchema,
  count: number,
  existingTargetsByType: Record<string, string[]> = {},
): Promise<number> {
  const now = Date.now();
  const statements: SqlStatement[] = [];
  const sampleAdjectives = [
    'Atomic',
    'Dynamic',
    'Structured',
    'Emergent',
    'Resilient',
    'Modular',
    'Iterative',
    'Cognitive',
    'Systemic',
    'Latent',
  ];
  const sampleNouns = [
    'Architecture',
    'Synthesis',
    'Framework',
    'Note',
    'Pattern',
    'Model',
    'Ledger',
    'Graph',
    'Index',
    'Essay',
  ];

  for (let i = 0; i < count; i++) {
    const id = generateId('obj');
    const adj = sampleAdjectives[i % sampleAdjectives.length];
    const noun = sampleNouns[(i * 3) % sampleNouns.length];
    const title = `${schema.name} #${i + 1}: ${adj} ${noun}`;

    const props: Record<string, PropertyValue> = {};
    for (const prop of schema.properties) {
      switch (prop.type) {
        case 'text':
          props[prop.id] = `${adj} ${noun} note ${i + 1}`;
          break;
        case 'url':
          props[prop.id] = `https://example.com/${schema.name.toLowerCase()}/${i + 1}`;
          break;
        case 'number':
          props[prop.id] = Number((((i * 7) % 50) / 10 + 0.5).toFixed(1));
          break;
        case 'date': {
          const year = 2015 + (i % 12);
          const month = String((i % 12) + 1).padStart(2, '0');
          const day = String((i % 28) + 1).padStart(2, '0');
          props[prop.id] = `${year}-${month}-${day}`;
          break;
        }
        case 'checkbox':
          props[prop.id] = i % 3 === 0;
          break;
        case 'select': {
          const opts = (prop.config as { options: SelectOption[] }).options;
          if (opts && opts.length > 0) {
            props[prop.id] = opts[i % opts.length].id;
          }
          break;
        }
        case 'multi_select': {
          const opts = (prop.config as { options: SelectOption[] }).options;
          if (opts && opts.length > 0) {
            props[prop.id] = [opts[i % opts.length].id];
          }
          break;
        }
        case 'relation': {
          const relCfg = prop.config as { targetTypeId: string };
          const candidates = existingTargetsByType[relCfg.targetTypeId];
          if (candidates && candidates.length > 0) {
            const targetId = candidates[i % candidates.length];
            props[prop.id] = [targetId];
            statements.push({
              sql: 'INSERT OR IGNORE INTO object_relations (source_object_id, property_id, target_object_id) VALUES (?, ?, ?)',
              params: [id, prop.id, targetId],
            });
          }
          break;
        }
      }
    }

    const ts = now + i;
    statements.unshift({
      sql: `INSERT INTO space_objects
        (id, space_id, type_id, title, icon, cover_image, properties_json, plain_body, is_archived, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, NULL, ?, ?, 0, ?, ?)`,
      params: [
        id,
        schema.spaceId,
        schema.id,
        title,
        schema.icon,
        JSON.stringify(props),
        `Mock generated content for ${title}.`,
        ts,
        ts,
      ],
    });
  }

  await dbClient.transaction(statements);
  return count;
}

export interface WorkspaceBackupSnapshot extends SyncSnapshotPayload {
  backend: PersistenceBackend;
}

export async function exportWorkspaceSnapshot(): Promise<WorkspaceBackupSnapshot> {
  const [{ backend }, latestSeq, objectTypes, objects, views, deletedIds] = await Promise.all([
    dbClient.getBackendInfo(),
    getLastPulledSeq(),
    dbClient.query<SyncObjectTypeRow>(
      'SELECT * FROM object_types ORDER BY is_system ASC, created_at ASC',
    ),
    dbClient.query<SyncSpaceObjectRow>('SELECT * FROM space_objects ORDER BY created_at ASC'),
    dbClient.query<SyncCollectionViewRow>('SELECT * FROM collection_views'),
    dbClient.query<SyncDeletedIdRow>('SELECT * FROM deleted_ids'),
  ]);

  return {
    version: 2,
    exportedAt: new Date().toISOString(),
    latestSeq,
    backend,
    objectTypes,
    objects,
    views,
    deletedIds,
  };
}

function normalizeImportedTypeRow(raw: Record<string, unknown>, now: number): SyncObjectTypeRow | null {
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  if (!id) return null;
  const spaceId =
    (typeof raw.space_id === 'string' ? raw.space_id : undefined) ??
    (typeof raw.spaceId === 'string' ? raw.spaceId : undefined) ??
    DEFAULT_SPACE_ID;
  const name = typeof raw.name === 'string' && raw.name ? raw.name : 'Untitled Type';
  const pluralName =
    (typeof raw.plural_name === 'string' ? raw.plural_name : undefined) ??
    (typeof raw.pluralName === 'string' ? raw.pluralName : undefined) ??
    name;
  const propertiesJson =
    typeof raw.properties_json === 'string'
      ? raw.properties_json
      : JSON.stringify(Array.isArray(raw.properties) ? raw.properties : []);
  const isSystemRaw = raw.is_system ?? raw.isSystem;
  const createdAt = Number(raw.created_at ?? raw.createdAt ?? now);
  const updatedAt = Number(raw.updated_at ?? raw.updatedAt ?? now);

  return {
    id,
    space_id: spaceId,
    name,
    plural_name: pluralName,
    icon: typeof raw.icon === 'string' && raw.icon ? raw.icon : 'Hexagon',
    color: typeof raw.color === 'string' && raw.color ? raw.color : '#6B7280',
    description: typeof raw.description === 'string' ? raw.description : null,
    properties_json: propertiesJson,
    is_system: isSystemRaw === true || isSystemRaw === 1 ? 1 : 0,
    created_at: Number.isFinite(createdAt) ? createdAt : now,
    updated_at: Number.isFinite(updatedAt) ? updatedAt : now,
  };
}

function normalizeImportedObjectRow(
  raw: Record<string, unknown>,
  now: number,
): SyncSpaceObjectRow | null {
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  const typeId =
    (typeof raw.type_id === 'string' ? raw.type_id : undefined) ??
    (typeof raw.typeId === 'string' ? raw.typeId : undefined) ??
    '';
  if (!id || !typeId) return null;

  const spaceId =
    (typeof raw.space_id === 'string' ? raw.space_id : undefined) ??
    (typeof raw.spaceId === 'string' ? raw.spaceId : undefined) ??
    DEFAULT_SPACE_ID;
  const propertiesJson =
    typeof raw.properties_json === 'string'
      ? raw.properties_json
      : JSON.stringify(
          raw.properties && typeof raw.properties === 'object' ? raw.properties : {},
        );
  const plainBody =
    (typeof raw.plain_body === 'string' ? raw.plain_body : undefined) ??
    (typeof raw.plainBody === 'string' ? raw.plainBody : undefined) ??
    '';
  const coverImage =
    (typeof raw.cover_image === 'string' ? raw.cover_image : undefined) ??
    (typeof raw.coverImage === 'string' ? raw.coverImage : undefined) ??
    null;
  const isArchivedRaw = raw.is_archived ?? raw.isArchived;
  const createdAt = Number(raw.created_at ?? raw.createdAt ?? now);
  const updatedAt = Number(raw.updated_at ?? raw.updatedAt ?? now);

  return {
    id,
    space_id: spaceId,
    type_id: typeId,
    title: typeof raw.title === 'string' ? raw.title : '',
    icon: typeof raw.icon === 'string' ? raw.icon : null,
    cover_image: coverImage,
    properties_json: propertiesJson,
    plain_body: plainBody,
    is_archived: isArchivedRaw === true || isArchivedRaw === 1 ? 1 : 0,
    created_at: Number.isFinite(createdAt) ? createdAt : now,
    updated_at: Number.isFinite(updatedAt) ? updatedAt : now,
  };
}

function normalizeImportedViewRow(
  raw: Record<string, unknown>,
  now: number,
): SyncCollectionViewRow | null {
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  const typeId =
    (typeof raw.type_id === 'string' ? raw.type_id : undefined) ??
    (typeof raw.typeId === 'string' ? raw.typeId : undefined) ??
    '';
  if (!id || !typeId) return null;

  const layout = raw.layout === 'gallery' ? 'gallery' : 'table';
  const configJson =
    typeof raw.config_json === 'string'
      ? raw.config_json
      : JSON.stringify({
          filters: Array.isArray(raw.filters) ? raw.filters : [],
          filterConjunction: raw.filterConjunction === 'or' ? 'or' : 'and',
          sorts: Array.isArray(raw.sorts) ? raw.sorts : [],
          columnState: Array.isArray(raw.columnState) ? raw.columnState : undefined,
        });
  const updatedAt = Number(raw.updated_at ?? raw.updatedAt ?? now);

  return {
    id,
    type_id: typeId,
    name: typeof raw.name === 'string' && raw.name ? raw.name : layout === 'gallery' ? 'Cards' : 'All',
    layout,
    config_json: configJson,
    updated_at: Number.isFinite(updatedAt) && updatedAt > 0 ? updatedAt : now,
  };
}

/**
 * Imports a `version: 1` or `version: 2` workspace backup JSON snapshot,
 * applying records in topological order, rebuilding `object_relations`, and
 * enqueueing imported records into `sync_outbox`.
 */
export async function importWorkspaceSnapshot(
  raw: unknown,
): Promise<{ types: number; objects: number; views: number }> {
  if (!raw || typeof raw !== 'object') {
    throw new Error('INVALID_BACKUP_FORMAT');
  }
  const doc = raw as Record<string, unknown>;
  const version = doc.version;
  if (version !== 1 && version !== 2) {
    throw new Error('UNSUPPORTED_BACKUP_VERSION');
  }
  if (!Array.isArray(doc.objectTypes) || !Array.isArray(doc.objects) || !Array.isArray(doc.views)) {
    throw new Error('INVALID_BACKUP_FORMAT');
  }

  const now = Date.now();
  const types: SyncObjectTypeRow[] = [];
  for (const item of doc.objectTypes) {
    if (item && typeof item === 'object') {
      const normalized = normalizeImportedTypeRow(item as Record<string, unknown>, now);
      if (normalized) types.push(normalized);
    }
  }
  const objects: SyncSpaceObjectRow[] = [];
  for (const item of doc.objects) {
    if (item && typeof item === 'object') {
      const normalized = normalizeImportedObjectRow(item as Record<string, unknown>, now);
      if (normalized) objects.push(normalized);
    }
  }
  const views: SyncCollectionViewRow[] = [];
  for (const item of doc.views) {
    if (item && typeof item === 'object') {
      const normalized = normalizeImportedViewRow(item as Record<string, unknown>, now);
      if (normalized) views.push(normalized);
    }
  }

  const typesById = new Map<string, PropertySchema[]>();
  const statements: SqlStatement[] = [];

  for (const t of types) {
    let props: PropertySchema[] = [];
    try {
      props = JSON.parse(t.properties_json) as PropertySchema[];
    } catch {
      props = [];
    }
    typesById.set(t.id, props);

    statements.push({
      sql: `INSERT INTO object_types
              (id, space_id, name, plural_name, icon, color, description, properties_json, is_system, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
              space_id = excluded.space_id, name = excluded.name, plural_name = excluded.plural_name,
              icon = excluded.icon, color = excluded.color, description = excluded.description,
              properties_json = excluded.properties_json, is_system = excluded.is_system, updated_at = excluded.updated_at`,
      params: [
        t.id,
        t.space_id,
        t.name,
        t.plural_name,
        t.icon,
        t.color,
        t.description ?? null,
        t.properties_json,
        t.is_system,
        t.created_at,
        t.updated_at,
      ],
    });
    statements.push(...buildOutboxUpsertStmt('object_types', t.id, t, t.updated_at));
  }

  for (const o of objects) {
    if (!typesById.has(o.type_id)) continue;
    statements.push({
      sql: `INSERT INTO space_objects
              (id, space_id, type_id, title, icon, cover_image, properties_json, plain_body, is_archived, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
              space_id = excluded.space_id, type_id = excluded.type_id, title = excluded.title,
              icon = excluded.icon, cover_image = excluded.cover_image, properties_json = excluded.properties_json,
              plain_body = excluded.plain_body, is_archived = excluded.is_archived, updated_at = excluded.updated_at`,
      params: [
        o.id,
        o.space_id,
        o.type_id,
        o.title,
        o.icon ?? null,
        o.cover_image ?? null,
        o.properties_json,
        o.plain_body,
        o.is_archived,
        o.created_at,
        o.updated_at,
      ],
    });
    statements.push(...buildOutboxUpsertStmt('space_objects', o.id, o, o.updated_at));
  }

  for (const v of views) {
    if (!typesById.has(v.type_id)) continue;
    statements.push({
      sql: `INSERT INTO collection_views (id, type_id, name, layout, config_json, updated_at)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
              type_id = excluded.type_id, name = excluded.name, layout = excluded.layout,
              config_json = excluded.config_json, updated_at = excluded.updated_at`,
      params: [v.id, v.type_id, v.name, v.layout, v.config_json, v.updated_at],
    });
    statements.push(...buildOutboxUpsertStmt('collection_views', v.id, v, v.updated_at));
  }

  for (const o of objects) {
    const propsSchema = typesById.get(o.type_id);
    if (!propsSchema) continue;
    statements.push({
      sql: 'DELETE FROM object_relations WHERE source_object_id = ?',
      params: [o.id],
    });
    let props: Record<string, PropertyValue> = {};
    try {
      props = JSON.parse(o.properties_json) as Record<string, PropertyValue>;
    } catch {
      props = {};
    }
    for (const p of propsSchema) {
      if (p.type !== 'relation') continue;
      const rawTargets = props[p.id];
      if (!Array.isArray(rawTargets)) continue;
      for (const targetId of Array.from(new Set(rawTargets.filter(Boolean)))) {
        statements.push({
          sql: `INSERT OR IGNORE INTO object_relations (source_object_id, property_id, target_object_id)
                SELECT ?, ?, ?
                WHERE EXISTS (SELECT 1 FROM space_objects WHERE id = ?)`,
          params: [o.id, p.id, targetId, targetId],
        });
      }
    }
  }

  if (statements.length > 0) {
    await dbClient.transaction(statements);
    notifyLocalMutation();
  }

  return { types: types.length, objects: objects.length, views: views.length };
}
