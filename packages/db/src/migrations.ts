import { dbClient, type PersistenceBackend, type SqlStatement } from './client';
import { SCHEMA_SQL } from './schemaSql';
import { generateId } from '@cortix/core';
import type {
  ObjectTypeSchema,
  PropertyValue,
  SelectOption,
  SpaceObject,
} from '@cortix/core';

export const DEFAULT_SPACE_ID = 'space_default';

interface CountRow {
  cnt: number;
}

export async function runMigrationsAndSeed(): Promise<{ backend: PersistenceBackend }> {
  const { backend } = await dbClient.init(SCHEMA_SQL);

  const countRows = await dbClient.query<CountRow>(
    'SELECT COUNT(*) AS cnt FROM object_types',
  );
  const existingCount = Number(countRows[0]?.cnt ?? 0);

  if (existingCount === 0) {
    await seedInitialData();
  }

  return { backend };
}

export async function resetWorkspaceData(): Promise<{ backend: PersistenceBackend }> {
  const { backend } = await dbClient.reset(SCHEMA_SQL);
  await seedInitialData();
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

  const types = [tagType, pageType, personType, bookType];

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
        '# Welcome to Cortix\n\nIn Cortix, every note is a typed Object instead of a loose file in folders.\n\n- Define custom Object Types (Books, Authors, Projects, Ideas)\n- Attach 7 rich Property Types including cross-type Relations\n- Switch seamlessly between Table and Gallery views with SQLite-backed Filter & Sort\n- Inspect **Referenced By** backlinks on any object detail panel.',
      isArchived: false,
      createdAt: now + 2,
      updatedAt: now + 2,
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
      createdAt: now + 3,
      updatedAt: now + 3,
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
      createdAt: now + 4,
      updatedAt: now + 4,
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
      createdAt: now + 5,
      updatedAt: now + 5,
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
      createdAt: now + 6,
      updatedAt: now + 6,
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
      createdAt: now + 7,
      updatedAt: now + 7,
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
      createdAt: now + 8,
      updatedAt: now + 8,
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
      createdAt: now + 9,
      updatedAt: now + 9,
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
      createdAt: now + 10,
      updatedAt: now + 10,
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
    statements.push({
      sql: 'INSERT INTO collection_views (id, type_id, name, layout, config_json) VALUES (?, ?, ?, ?, ?)',
      params: [generateId('view'), t.id, 'All', 'table', defaultViewConfig],
    });
    statements.push({
      sql: 'INSERT INTO collection_views (id, type_id, name, layout, config_json) VALUES (?, ?, ?, ?, ?)',
      params: [generateId('view'), t.id, 'Cards', 'gallery', defaultViewConfig],
    });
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
    ['obj_book_systems', 'prop_book_author', 'obj_person_donella'],
    ['obj_book_dispossessed', 'prop_book_author', 'obj_person_leguin'],
    ['obj_book_notes', 'prop_book_author', 'obj_person_andy'],
    ['obj_book_steering', 'prop_book_author', 'obj_person_leguin'],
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

export interface WorkspaceBackupSnapshot {
  version: 1;
  exportedAt: string;
  backend: PersistenceBackend;
  objectTypes: Record<string, unknown>[];
  objects: Record<string, unknown>[];
  relations: Record<string, unknown>[];
  views: Record<string, unknown>[];
}

export async function exportWorkspaceSnapshot(): Promise<WorkspaceBackupSnapshot> {
  const [{ backend }, objectTypes, objects, relations, views] = await Promise.all([
    dbClient.getBackendInfo(),
    dbClient.query('SELECT * FROM object_types ORDER BY is_system ASC, created_at ASC'),
    dbClient.query('SELECT * FROM space_objects ORDER BY created_at ASC'),
    dbClient.query('SELECT * FROM object_relations'),
    dbClient.query('SELECT * FROM collection_views'),
  ]);

  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    backend,
    objectTypes,
    objects,
    relations,
    views,
  };
}
