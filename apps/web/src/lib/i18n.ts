import { useCallback } from 'react';
import { useSettingsStore, type Locale } from '@/stores/useSettingsStore';
import type {
  FilterOperator,
  PropertyType,
  SelectOptionColor,
  SystemPropertyKey,
} from '@cortix/core';

type WidenStrings<T> = {
  [K in keyof T]: T[K] extends string ? string : WidenStrings<T[K]>;
};

const en = {
  common: {
    confirm: 'Confirm',
    cancel: 'Cancel',
    close: 'Close',
    save: 'Save',
    saving: 'Saving...',
    delete: 'Delete',
    untitled: 'Untitled',
    empty: 'Empty',
    set: 'Set',
    today: 'Today',
    clear: 'Clear',
    clearAll: 'Clear all',
    configure: 'Configure',
    open: 'Open',
    edit: 'Edit',
    system: 'System',
    title: 'Title',
    createdAt: 'Created At',
    updatedAt: 'Updated At',
    and: 'AND',
    or: 'OR',
    where: 'Where',
    asc: 'Asc',
    desc: 'Desc',
  },
  app: {
    dbInitFailed: 'Database Initialization Failed',
    startingEngine: 'Starting Cortix Object Engine...',
    openNavigation: 'Open navigation',
    closeNavigation: 'Close navigation',
  },
  sidebar: {
    defaultSpaceSubtitle: 'Personal Object Space',
    expandSidebar: 'Expand sidebar',
    collapseSidebar: 'Collapse sidebar',
    objectTypes: 'Object Types',
    newObjectType: 'New Object Type',
    configureSchema: 'Configure {name} schema',
    engineToolsTitle: 'Workspace Engine Tools',
    engineToolsDesc:
      'Running local wa-sqlite in a Web Worker ({backend} VFS). Last query returned {count} rows in {duration} ms.',
    seeding: 'Seeding 1,000 objects...',
    seedType: 'Seed 1,000 {name}',
    objectsFallback: 'Objects',
    resetDemoWorkspace: 'Reset Demo Workspace',
    resetConfirmTitle: 'Reset demo workspace?',
    resetConfirmDesc:
      'This deletes all custom object types, objects, relations, and views, then restores the initial seed dataset.',
    resetConfirmAction: 'Reset Workspace',
    settings: 'Settings',
    settingsTooltip: 'Settings (⌘,)',
    resizeTitle: 'Drag to resize · Double-click to reset',
    resizeAriaLabel: 'Resize sidebar',
  },
  settings: {
    title: 'Settings',
    description: 'Workspace preferences, schema directory, and local SQLite storage.',
    closeAria: 'Close settings',
    sectionsAria: 'Settings sections',
    tabs: {
      general: 'General',
      types: 'Object Types',
      data: 'Data & Storage',
      about: 'About',
    },
    general: {
      languageTitle: 'Language',
      languageDesc: 'Choose the display language for Cortix UI.',
      english: 'English',
      chinese: '简体中文',
      identityTitle: 'Workspace Identity',
      identityDesc:
        'Customize the space label displayed in the sidebar and mobile header.',
      spaceName: 'Space Name',
      spaceSubtitle: 'Space Subtitle',
      sidebarWidthTitle: 'Desktop Sidebar Width',
      sidebarWidthDesc:
        'Adjust between {min}px and {max}px (or drag divider).',
      resetWidth: 'Reset ({width}px)',
      showLatencyTitle: 'Show query latency indicator',
      showLatencyDesc:
        'Display SQLite query execution time (ms) in toolbar and sidebar footer.',
      restoreDefaults: 'Restore Default Preferences',
    },
    types: {
      heading: 'Object Types ({count})',
      subheading: 'Manage schemas, properties, and card badges across your space.',
      newType: 'New Type',
      meta: '{props} properties · {objs} objects',
    },
    data: {
      heading: 'Local SQLite Engine & Backups',
      subheading: 'All objects, relations, and views are stored locally in your browser.',
      storageVfs: 'Storage VFS',
      totalObjects: 'Total Objects',
      lastQuery: 'Last Query',
      exportTitle: 'Export Workspace Snapshot',
      exportDesc:
        'Download a JSON backup of all object types, objects, relations, and views.',
      exporting: 'Exporting...',
      exportJson: 'Export JSON',
      exportedBanner: 'Exported {types} types & {objects} objects.',
      seedTitle: 'Benchmark Dataset Generator',
      seedDesc:
        'Insert 1,000 mock objects into a selected type to test virtualized scrolling & SQLite speed.',
      seedAria: 'Target object type for seeding',
      seedingBtn: 'Seeding...',
      seedBtn: 'Seed 1,000 Objects',
      dangerTitle: 'Danger Zone · Reset Demo Workspace',
      dangerDesc:
        'Clears all custom types and objects and restores the initial seed dataset.',
      resetBtn: 'Reset Workspace',
    },
    about: {
      version: 'Cortix v0.1.0',
      tagline: 'Phase 1: Static Object Engine · “Everything is an Object”',
      shortcutsTitle: 'Keyboard Shortcuts',
      shortcutSettings: 'Open / Close Settings',
      shortcutInlineEdit: 'Commit / Cancel Inline Cell Edit',
      shortcutResetWidth: 'Reset Sidebar Width',
      shortcutResetWidthHint: 'Double-click divider',
    },
  },
  toolbar: {
    schema: 'Schema',
    newObject: 'New {name}',
    deleteViewTitle: 'Delete {name} view',
    addViewTitle: 'Add custom view',
    viewLabel: 'View',
    createViewTitle: 'Create Collection View',
    viewNamePlaceholder: 'e.g. Reading Now, Favorites...',
    table: 'Table',
    gallery: 'Gallery',
    createViewBtn: 'Create View',
    layoutSwitcherAria: 'Layout switcher',
    tableTooltip: 'Table layout',
    galleryTooltip: 'Gallery layout',
    searchPlaceholder: 'Search {name}...',
    columns: 'Columns',
    visibleColumns: 'Visible Columns',
  },
  filter: {
    label: 'Filter',
    heading: 'Filters',
    empty: 'No filters applied. Add a condition to narrow objects.',
    addFilter: 'Add Filter',
    removeFilter: 'Remove filter',
    valuePlaceholder: 'Value...',
    selectObject: 'Select object...',
    selectOption: 'Select option...',
    checked: 'Checked',
    unchecked: 'Unchecked',
  },
  sort: {
    label: 'Sort',
    heading: 'Sort Rules',
    empty: 'Default order (newest created first).',
    addSort: 'Add Sort',
    removeSort: 'Remove sort',
  },
  table: {
    editProperty: 'Edit property',
    hideColumn: 'Hide column',
    addPropertyColumn: 'Add new property column',
    openObjectDetails: 'Open object details',
    noMatching: 'No matching {name}.',
    loadingCollection: 'Loading collection...',
    untitledPrefix: 'Untitled {name}',
  },
  gallery: {
    noMatching: 'No matching {name}',
    noNotesYet: 'No notes yet.',
  },
  schemaModal: {
    configureTitle: 'Configure {name}',
    newTitle: 'New Object Type',
    subtitle: 'Define fields, icon, color, and card summary properties.',
    singularName: 'Singular Name *',
    singularPlaceholder: 'e.g. Author, Book, Project',
    pluralName: 'Plural Name (Sidebar)',
    pluralPlaceholder: 'e.g. Authors, Books, Projects',
    description: 'Description',
    descriptionPlaceholder: 'Optional description of what this object type represents',
    themeColor: 'Theme Color',
    selectColorAria: 'Select color {color}',
    iconLabel: 'Icon (Lucide or Emoji)',
    iconPlaceholder: 'Emoji or icon name',
    propertiesHeading: 'Properties ({count})',
    propertiesSubheading:
      'Ordered fields rendered in Table columns, Gallery cards, and Detail view.',
    addProperty: 'Add Property',
    noProperties:
      'No custom properties yet. Every object already includes Title and Body.',
    visibleOnCards: 'Visible on Gallery cards',
    hiddenOnCards: 'Hidden on Gallery cards',
    moveUp: 'Move up',
    moveDown: 'Move down',
    editProperty: 'Edit property',
    deleteProperty: 'Delete property',
    deleteType: 'Delete Type',
    systemTypeHint: 'System type (cannot be deleted)',
    saveChanges: 'Save Changes',
    createObjectType: 'Create Object Type',
    confirmDeleteTypeTitle: 'Delete “{name}”?',
    confirmDeleteTypeDesc:
      'This permanently deletes this object type, all its objects, and its views.',
    confirmDeletePropTitle: 'Delete Property?',
    confirmDeletePropDesc:
      'Removing this property deletes its definition and cleans its values from all objects of this type.',
  },
  propertyConfig: {
    propertyName: 'Property Name',
    propertyNamePlaceholder: 'e.g. Rating, Status, Author...',
    propertyType: 'Property Type',
    placeholder: 'Placeholder',
    urlPlaceholderHint: 'https://example.com',
    textPlaceholderHint: 'Optional placeholder text',
    format: 'Format',
    formatInteger: 'Integer',
    formatDecimal: 'Decimal',
    formatCurrency: 'Currency ($)',
    decimals: 'Decimals',
    includeTime: 'Include time (HH:mm)',
    optionsCount: 'Options ({count})',
    removeOptionAria: 'Remove option',
    addOptionPlaceholder: 'Add option...',
    targetObjectType: 'Target Object Type',
    linksTo: 'Links to {name}',
    allowMultiple: 'Allow multiple linked objects',
    showOnCards: 'Show on Gallery Cards',
    convertWarningTitle: 'Confirm Type Conversion',
    convertWarningDesc:
      'Changing this property’s type will convert compatible values and safely reset incompatible existing values to empty. Click Confirm Convert to proceed.',
    confirmConvert: 'Confirm Convert',
    saveProperty: 'Save Property',
    addProperty: 'Add Property',
  },
  propertyTypes: {
    text: 'Text',
    url: 'URL',
    number: 'Number',
    date: 'Date',
    checkbox: 'Checkbox',
    select: 'Select',
    multi_select: 'Multi-Select',
    relation: 'Relation',
  },
  propertyTypeDescriptions: {
    text: 'Single-line text',
    url: 'Website hyperlink',
    number: 'Integer, decimal, or currency',
    date: 'Calendar date or timestamp',
    checkbox: 'True / false toggle',
    select: 'Single colored tag option',
    multi_select: 'Multiple colored tag options',
    relation: 'Link to objects of a target type',
  },
  operators: {
    contains: 'Contains',
    not_contains: 'Does not contain',
    eq: 'Equals',
    neq: 'Not equals',
    is: 'Is',
    is_not: 'Is not',
    after: 'After',
    on_or_after: 'On or after',
    before: 'Before',
    on_or_before: 'On or before',
    is_empty: 'Is empty',
    is_not_empty: 'Is not empty',
  },
  colors: {
    gray: 'Gray',
    red: 'Red',
    orange: 'Orange',
    amber: 'Amber',
    green: 'Green',
    blue: 'Blue',
    purple: 'Purple',
    pink: 'Pink',
  },
  detail: {
    objectDetailsTitle: 'Object Details',
    loadingObject: 'Loading object...',
    objectNotFound: 'Object not found.',
    objectFallback: 'Object',
    backCount: 'Back ({count})',
    cover: 'Cover',
    setCoverTitle: 'Set cover',
    cardCover: 'Card Cover',
    applyGradient: 'Apply gradient cover',
    coverUrlPlaceholder: 'Image URL...',
    removeCover: 'Remove Cover',
    fullPage: 'Full page',
    expandFullPage: 'Expand to full page',
    deleteObject: 'Delete object',
    closeModalAria: 'Close modal',
    changeIcon: 'Change icon',
    createdUpdated: 'Created {created} · Updated {updated}',
    addProperty: 'Add Property',
    notes: 'Notes',
    write: 'Write',
    preview: 'Preview',
    notesPlaceholder:
      'Write Markdown notes for this object... (Block editor arrives in Phase 2)',
    nothingWritten: 'Nothing written yet.',
    detectedLinks: 'Detected Links ({count})',
    confirmDeleteTitle: 'Delete “{name}”?',
    confirmDeleteDesc:
      'This permanently deletes this object and removes any links pointing to it.',
    confirmDeleteAction: 'Delete Object',
  },
  backlinks: {
    heading: 'Referenced By ({count})',
    loading: 'Loading incoming references...',
    empty: 'No other objects link to this item yet.',
    via: 'via {name}',
  },
  cells: {
    invalidUrl: 'Invalid URL (use http:// or https://)',
    editUrl: 'Edit URL',
    pickDate: 'Pick a date',
    time: 'Time',
    toggleCheckbox: 'Toggle checkbox',
    selectPrompt: 'Select...',
    removeLabel: 'Remove {label}',
    searchOrCreateOption: 'Search or create option...',
    createLabel: 'Create “{label}”',
    emptyOptionsHint: 'Type a label and press Enter to add an option.',
    clearSelection: 'Clear selection',
    linkTarget: 'Link {name}...',
    linkTargetTitle: 'Link {name}',
    unlinkTarget: 'Unlink {label}',
    linkHeading: 'Link {name}',
    multiple: 'Multiple',
    single: 'Single',
    searchOrCreateObject: 'Search or create {name}...',
    createAndLink: 'Create & link {type} “{query}”',
    noObjectsYet: 'No {name} yet. Type a name to create one.',
  },
} as const;

export type TranslationDict = WidenStrings<typeof en>;

const zh: TranslationDict = {
  common: {
    confirm: '确认',
    cancel: '取消',
    close: '关闭',
    save: '保存',
    saving: '保存中...',
    delete: '删除',
    untitled: '无标题',
    empty: '空',
    set: '设置',
    today: '今天',
    clear: '清除',
    clearAll: '全部清除',
    configure: '配置',
    open: '打开',
    edit: '编辑',
    system: '系统',
    title: '标题',
    createdAt: '创建时间',
    updatedAt: '更新时间',
    and: '且 (AND)',
    or: '或 (OR)',
    where: '当',
    asc: '升序',
    desc: '降序',
  },
  app: {
    dbInitFailed: '数据库初始化失败',
    startingEngine: '正在启动 Cortix 对象引擎...',
    openNavigation: '打开导航栏',
    closeNavigation: '关闭导航栏',
  },
  sidebar: {
    defaultSpaceSubtitle: '个人对象知识空间',
    expandSidebar: '展开侧边栏',
    collapseSidebar: '收起侧边栏',
    objectTypes: '对象类型',
    newObjectType: '新建对象类型',
    configureSchema: '配置 {name} 结构',
    engineToolsTitle: '本地引擎工具',
    engineToolsDesc:
      '本地 wa-sqlite 运行于 Web Worker（{backend} VFS）。最近查询返回 {count} 条，耗时 {duration} ms。',
    seeding: '正在生成 1,000 条数据...',
    seedType: '生成 1,000 条 {name}',
    objectsFallback: '对象',
    resetDemoWorkspace: '重置演示空间',
    resetConfirmTitle: '确认重置演示空间？',
    resetConfirmDesc:
      '此操作会删除所有自定义对象类型、对象实例、关联关系和视图，并恢复初始演示数据。',
    resetConfirmAction: '重置工作区',
    settings: '设置',
    settingsTooltip: '设置 (⌘,)',
    resizeTitle: '左右拖拽调宽 · 双击恢复默认',
    resizeAriaLabel: '调整侧边栏宽度',
  },
  settings: {
    title: '设置',
    description: '工作区偏好、对象结构目录与本地 SQLite 存储管理。',
    closeAria: '关闭设置',
    sectionsAria: '设置分类',
    tabs: {
      general: '常规',
      types: '对象类型',
      data: '数据与存储',
      about: '关于',
    },
    general: {
      languageTitle: '界面语言 (Language)',
      languageDesc: '选择 Cortix 界面显示语言。',
      english: 'English',
      chinese: '简体中文',
      identityTitle: '工作区信息',
      identityDesc: '自定义侧边栏与移动端顶栏展示的空间名称与副标题。',
      spaceName: '空间名称',
      spaceSubtitle: '空间副标题',
      sidebarWidthTitle: '桌面端侧边栏宽度',
      sidebarWidthDesc: '支持 {min}px 至 {max}px 调节（或直接拖拽侧栏分隔线）。',
      resetWidth: '恢复默认 ({width}px)',
      showLatencyTitle: '显示查询耗时',
      showLatencyDesc: '在工具栏与侧边栏底部展示 SQLite 查询耗时（ms）。',
      restoreDefaults: '恢复默认偏好',
    },
    types: {
      heading: '对象类型 ({count})',
      subheading: '集中管理工作区内的对象结构、属性字段与画廊展示设置。',
      newType: '新建类型',
      meta: '{props} 个属性 · {objs} 个对象',
    },
    data: {
      heading: '本地 SQLite 引擎与备份',
      subheading: '所有对象、关联关系与视图均纯本地持久化保存在浏览器中。',
      storageVfs: '存储后端',
      totalObjects: '对象总数',
      lastQuery: '最近查询',
      exportTitle: '导出工作区快照',
      exportDesc: '下载包含全部对象类型、实例、关联边表与视图的 JSON 备份文件。',
      exporting: '导出中...',
      exportJson: '导出 JSON',
      exportedBanner: '已导出 {types} 个类型与 {objects} 个对象。',
      seedTitle: '压测数据生成器',
      seedDesc: '向指定对象类型批量插入 1,000 条模拟数据，以验证虚拟滚动与 SQLite 查询性能。',
      seedAria: '选择生成目标对象类型',
      seedingBtn: '生成中...',
      seedBtn: '生成 1,000 条对象',
      dangerTitle: '危险操作 · 重置演示空间',
      dangerDesc: '清空所有自定义类型与对象数据，并重新写入初始演示数据。',
      resetBtn: '重置工作区',
    },
    about: {
      version: 'Cortix v0.1.0',
      tagline: '阶段一：静态对象引擎 · “万物皆对象”',
      shortcutsTitle: '快捷键',
      shortcutSettings: '打开 / 关闭设置',
      shortcutInlineEdit: '提交 / 取消行内单元格编辑',
      shortcutResetWidth: '重置侧边栏宽度',
      shortcutResetWidthHint: '双击分隔线',
    },
  },
  toolbar: {
    schema: '结构配置',
    newObject: '新建 {name}',
    deleteViewTitle: '删除 {name} 视图',
    addViewTitle: '新增自定义视图',
    viewLabel: '视图',
    createViewTitle: '新建集合视图',
    viewNamePlaceholder: '例如：在读书籍、我的收藏...',
    table: '表格',
    gallery: '画廊',
    createViewBtn: '创建视图',
    layoutSwitcherAria: '视图布局切换',
    tableTooltip: '表格视图',
    galleryTooltip: '画廊视图',
    searchPlaceholder: '搜索 {name}...',
    columns: '列显隐',
    visibleColumns: '显示列',
  },
  filter: {
    label: '筛选',
    heading: '筛选条件',
    empty: '暂无筛选条件，点击下方按钮添加条件。',
    addFilter: '添加筛选',
    removeFilter: '移除筛选',
    valuePlaceholder: '输入值...',
    selectObject: '选择对象...',
    selectOption: '选择选项...',
    checked: '已勾选',
    unchecked: '未勾选',
  },
  sort: {
    label: '排序',
    heading: '排序规则',
    empty: '默认排序（按创建时间倒序）。',
    addSort: '添加排序',
    removeSort: '移除排序',
  },
  table: {
    editProperty: '编辑属性',
    hideColumn: '隐藏列',
    addPropertyColumn: '添加新属性列',
    openObjectDetails: '打开对象详情',
    noMatching: '暂无匹配的 {name}。',
    loadingCollection: '正在加载集合...',
    untitledPrefix: '未命名 {name}',
  },
  gallery: {
    noMatching: '暂无匹配的 {name}',
    noNotesYet: '暂无正文内容。',
  },
  schemaModal: {
    configureTitle: '配置 {name}',
    newTitle: '新建对象类型',
    subtitle: '配置对象类型的字段、图标、主题色与画廊卡片摘要属性。',
    singularName: '单数名称 *',
    singularPlaceholder: '例如：Author、Book、Project',
    pluralName: '复数名称（侧边栏显示）',
    pluralPlaceholder: '例如：Authors、Books、Projects',
    description: '描述',
    descriptionPlaceholder: '可选：描述该对象类型的用途',
    themeColor: '主题色',
    selectColorAria: '选择颜色 {color}',
    iconLabel: '图标（Lucide 或 Emoji）',
    iconPlaceholder: 'Emoji 或图标名',
    propertiesHeading: '属性列表 ({count})',
    propertiesSubheading: '有序字段将同步用于表格列、画廊卡片与详情页属性栏。',
    addProperty: '添加属性',
    noProperties: '暂无自定义属性。每个对象默认自带“标题”和“正文”。',
    visibleOnCards: '在画廊卡片上展示',
    hiddenOnCards: '在画廊卡片上隐藏',
    moveUp: '上移',
    moveDown: '下移',
    editProperty: '编辑属性',
    deleteProperty: '删除属性',
    deleteType: '删除类型',
    systemTypeHint: '系统内置类型（不可删除）',
    saveChanges: '保存更改',
    createObjectType: '创建对象类型',
    confirmDeleteTypeTitle: '确认删除“{name}”？',
    confirmDeleteTypeDesc: '此操作将永久删除该对象类型及其下所有对象和视图。',
    confirmDeletePropTitle: '确认删除属性？',
    confirmDeletePropDesc: '删除属性后将移除字段定义，并清理该类型所有对象中的对应属性值。',
  },
  propertyConfig: {
    propertyName: '属性名称',
    propertyNamePlaceholder: '例如：评分、阅读状态、作者...',
    propertyType: '属性类型',
    placeholder: '占位提示',
    urlPlaceholderHint: 'https://example.com',
    textPlaceholderHint: '可选占位文本',
    format: '数字格式',
    formatInteger: '整数',
    formatDecimal: '小数',
    formatCurrency: '货币 ($)',
    decimals: '小数位',
    includeTime: '包含时间 (HH:mm)',
    optionsCount: '选项列表 ({count})',
    removeOptionAria: '移除选项',
    addOptionPlaceholder: '添加选项...',
    targetObjectType: '目标对象类型',
    linksTo: '关联至 {name}',
    allowMultiple: '允许关联多个对象',
    showOnCards: '在画廊卡片上展示',
    convertWarningTitle: '确认转换属性类型',
    convertWarningDesc:
      '修改已有属性的类型将尝试转换兼容值，不兼容的旧属性值会安全清空为未设置。点击“确认转换”继续。',
    confirmConvert: '确认转换',
    saveProperty: '保存属性',
    addProperty: '添加属性',
  },
  propertyTypes: {
    text: '文本',
    url: '超链接',
    number: '数字',
    date: '日期',
    checkbox: '复选框',
    select: '单选',
    multi_select: '多选',
    relation: '关联',
  },
  propertyTypeDescriptions: {
    text: '单行文本',
    url: '网址超链接',
    number: '整数、小数或货币',
    date: '日历日期或时间戳',
    checkbox: '布尔勾选框',
    select: '单个彩色标签选项',
    multi_select: '多个彩色标签选项',
    relation: '关联到指定类型的对象',
  },
  operators: {
    contains: '包含',
    not_contains: '不包含',
    eq: '等于',
    neq: '不等于',
    is: '是',
    is_not: '不是',
    after: '晚于',
    on_or_after: '不早于',
    before: '早于',
    on_or_before: '不晚于',
    is_empty: '为空',
    is_not_empty: '不为空',
  },
  colors: {
    gray: '灰色',
    red: '红色',
    orange: '橙色',
    amber: '琥珀',
    green: '绿色',
    blue: '蓝色',
    purple: '紫色',
    pink: '粉色',
  },
  detail: {
    objectDetailsTitle: '对象详情',
    loadingObject: '正在加载对象...',
    objectNotFound: '未找到该对象。',
    objectFallback: '对象',
    backCount: '返回 ({count})',
    cover: '封面',
    setCoverTitle: '设置封面',
    cardCover: '卡片封面',
    applyGradient: '应用渐变封面',
    coverUrlPlaceholder: '图片 URL...',
    removeCover: '移除封面',
    fullPage: '全屏打开',
    expandFullPage: '展开为全屏页面',
    deleteObject: '删除对象',
    closeModalAria: '关闭弹窗',
    changeIcon: '更换图标',
    createdUpdated: '创建于 {created} · 更新于 {updated}',
    addProperty: '添加属性',
    notes: '正文笔记',
    write: '编辑',
    preview: '预览',
    notesPlaceholder: '为此对象撰写 Markdown 笔记...（块级富文本编辑器将在阶段二上线）',
    nothingWritten: '暂无正文内容。',
    detectedLinks: '已识别链接 ({count})',
    confirmDeleteTitle: '确认删除“{name}”？',
    confirmDeleteDesc: '此操作将永久删除该对象，并移除指向它的关联链接。',
    confirmDeleteAction: '删除对象',
  },
  backlinks: {
    heading: '被引用 ({count})',
    loading: '正在加载反向引用...',
    empty: '暂无其他对象引用此条目。',
    via: '来自 {name}',
  },
  cells: {
    invalidUrl: '网址无效（请使用 http:// 或 https://）',
    editUrl: '编辑网址',
    pickDate: '选择日期',
    time: '时间',
    toggleCheckbox: '切换勾选状态',
    selectPrompt: '请选择...',
    removeLabel: '移除 {label}',
    searchOrCreateOption: '搜索或输入回车新建选项...',
    createLabel: '新建“{label}”',
    emptyOptionsHint: '输入标签名并按回车即可新建选项。',
    clearSelection: '清除选择',
    linkTarget: '关联 {name}...',
    linkTargetTitle: '关联 {name}',
    unlinkTarget: '取消关联 {label}',
    linkHeading: '关联 {name}',
    multiple: '多选',
    single: '单选',
    searchOrCreateObject: '搜索或新建 {name}...',
    createAndLink: '新建并关联 {type}“{query}”',
    noObjectsYet: '暂无 {name}，输入名称可直接新建并关联。',
  },
};

type Join<K, P> = K extends string
  ? P extends string
    ? `${K}.${P}`
    : never
  : never;

type DotPaths<T> = {
  [K in keyof T]: T[K] extends string
    ? K & string
    : T[K] extends Record<string, unknown>
      ? Join<K & string, DotPaths<T[K]>>
      : never;
}[keyof T];

export type TranslationKey = DotPaths<TranslationDict>;

const DICTIONARIES: Record<Locale, TranslationDict> = {
  en,
  zh,
};

function resolvePath(dict: TranslationDict, key: string): string {
  const parts = key.split('.');
  let current: unknown = dict;
  for (const part of parts) {
    if (current && typeof current === 'object' && part in current) {
      current = (current as Record<string, unknown>)[part];
    } else {
      return key;
    }
  }
  return typeof current === 'string' ? current : key;
}

export function translate(
  locale: Locale,
  key: TranslationKey,
  params?: Record<string, string | number>,
): string {
  const dict = DICTIONARIES[locale] ?? en;
  let text = resolvePath(dict, key);
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      text = text.replaceAll(`{${k}}`, String(v));
    }
  }
  return text;
}

export function useI18n() {
  const locale = useSettingsStore((s) => s.locale);
  const setLocale = useSettingsStore((s) => s.setLocale);

  const t = useCallback(
    (key: TranslationKey, params?: Record<string, string | number>) =>
      translate(locale, key, params),
    [locale],
  );

  return { locale, setLocale, t };
}

export function getLocalizedOperatorLabel(
  locale: Locale,
  operator: FilterOperator,
  kind: PropertyType | SystemPropertyKey,
): string {
  if (kind === 'number' || kind === 'createdAt' || kind === 'updatedAt') {
    switch (operator) {
      case 'eq':
        return '=';
      case 'neq':
        return '!=';
      case 'gt':
        return '>';
      case 'gte':
        return '>=';
      case 'lt':
        return '<';
      case 'lte':
        return '<=';
      case 'is_empty':
        return translate(locale, 'operators.is_empty');
      case 'is_not_empty':
        return translate(locale, 'operators.is_not_empty');
      default:
        return operator;
    }
  }
  if (kind === 'date') {
    switch (operator) {
      case 'eq':
        return translate(locale, 'operators.is');
      case 'neq':
        return translate(locale, 'operators.is_not');
      case 'gt':
        return translate(locale, 'operators.after');
      case 'gte':
        return translate(locale, 'operators.on_or_after');
      case 'lt':
        return translate(locale, 'operators.before');
      case 'lte':
        return translate(locale, 'operators.on_or_before');
      case 'is_empty':
        return translate(locale, 'operators.is_empty');
      case 'is_not_empty':
        return translate(locale, 'operators.is_not_empty');
      default:
        return operator;
    }
  }
  if (kind === 'checkbox' || kind === 'select') {
    if (operator === 'eq') return translate(locale, 'operators.is');
    if (operator === 'neq') return translate(locale, 'operators.is_not');
  }
  const key = `operators.${operator}` as TranslationKey;
  return translate(locale, key);
}

export function getLocalizedColorLabel(
  locale: Locale,
  color: SelectOptionColor,
): string {
  return translate(locale, `colors.${color}` as TranslationKey);
}
