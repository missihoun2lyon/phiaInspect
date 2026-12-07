/**
 * Schéma SQLite et migrations.
 *
 * Règle : ne jamais modifier une migration déjà publiée. Pour faire évoluer le schéma, ajouter une
 * nouvelle entrée à la fin de MIGRATIONS ; elle s'exécute une seule fois sur chaque appareil.
 */
export const MIGRATIONS: readonly string[] = [
  /* 1 : schéma initial */ `
  CREATE TABLE inspections (
    id TEXT PRIMARY KEY NOT NULL,
    kind TEXT NOT NULL DEFAULT 'static_racking',
    schema_version INTEGER NOT NULL,
    is_demo INTEGER NOT NULL DEFAULT 0,
    ref TEXT NOT NULL DEFAULT '',
    mission TEXT NOT NULL DEFAULT '',
    client_name TEXT NOT NULL DEFAULT '',
    site_name TEXT NOT NULL DEFAULT '',
    site_address TEXT NOT NULL DEFAULT '',
    date TEXT NOT NULL DEFAULT '',
    inspector TEXT NOT NULL DEFAULT '',
    conventions TEXT NOT NULL,
    meta TEXT NOT NULL,
    install TEXT NOT NULL,
    report TEXT NOT NULL,
    settings TEXT NOT NULL,
    selection TEXT NOT NULL,
    seq INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    row_updated_at TEXT
  );
  CREATE TABLE cells (
    id TEXT PRIMARY KEY NOT NULL, inspection_id TEXT NOT NULL, sort INTEGER NOT NULL, code TEXT NOT NULL, row_updated_at TEXT
  );
  CREATE TABLE aisles (
    id TEXT PRIMARY KEY NOT NULL, inspection_id TEXT NOT NULL, cell_id TEXT NOT NULL, sort INTEGER NOT NULL, code TEXT NOT NULL,
    pos_prefix TEXT NOT NULL DEFAULT '', done INTEGER NOT NULL DEFAULT 0, row_updated_at TEXT
  );
  CREATE TABLE positions (
    id TEXT PRIMARY KEY NOT NULL, inspection_id TEXT NOT NULL, aisle_id TEXT NOT NULL, sort INTEGER NOT NULL, code TEXT NOT NULL, row_updated_at TEXT
  );
  CREATE TABLE levels (
    id TEXT PRIMARY KEY NOT NULL, inspection_id TEXT NOT NULL, n INTEGER NOT NULL, ground INTEGER NOT NULL DEFAULT 0,
    label TEXT NOT NULL DEFAULT '', row_updated_at TEXT
  );
  CREATE TABLE slot_marks (
    id TEXT PRIMARY KEY NOT NULL, inspection_id TEXT NOT NULL, position_id TEXT NOT NULL, level_id TEXT NOT NULL,
    status TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', marked_at TEXT NOT NULL, row_updated_at TEXT
  );
  CREATE TABLE findings (
    id TEXT PRIMARY KEY NOT NULL, inspection_id TEXT NOT NULL, num INTEGER NOT NULL,
    cell_id TEXT NOT NULL, aisle_id TEXT NOT NULL, position_id TEXT NOT NULL, level_ids TEXT NOT NULL,
    marker TEXT NOT NULL DEFAULT '', sides TEXT NOT NULL DEFAULT '[]',
    component TEXT NOT NULL, defect TEXT NOT NULL, defect_text TEXT NOT NULL DEFAULT '',
    severity TEXT NOT NULL, action TEXT NOT NULL DEFAULT '', action_text TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '', measure TEXT NOT NULL DEFAULT '', unit TEXT NOT NULL DEFAULT 'mm',
    qty INTEGER NOT NULL DEFAULT 1, part_ref TEXT NOT NULL DEFAULT '', material_id TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '', photo_ids TEXT NOT NULL DEFAULT '[]', snap TEXT,
    observed_at TEXT NOT NULL, updated_at TEXT NOT NULL, row_updated_at TEXT
  );
  CREATE TABLE checklist_items (
    id TEXT PRIMARY KEY NOT NULL, inspection_id TEXT NOT NULL, sort INTEGER NOT NULL, family TEXT NOT NULL, label TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'nv', note TEXT NOT NULL DEFAULT '', row_updated_at TEXT
  );
  CREATE TABLE materials (
    id TEXT PRIMARY KEY NOT NULL, inspection_id TEXT NOT NULL, sort INTEGER NOT NULL, code TEXT NOT NULL, label TEXT NOT NULL DEFAULT '',
    section TEXT NOT NULL DEFAULT '', dims TEXT NOT NULL DEFAULT '', finish TEXT NOT NULL DEFAULT '', row_updated_at TEXT
  );
  CREATE TABLE part_overrides (
    id TEXT PRIMARY KEY NOT NULL, inspection_id TEXT NOT NULL, part_key TEXT NOT NULL, qty INTEGER, charac TEXT NOT NULL DEFAULT '',
    ok INTEGER NOT NULL DEFAULT 0, row_updated_at TEXT
  );
  CREATE TABLE photos (
    id TEXT PRIMARY KEY NOT NULL, inspection_id TEXT NOT NULL, file_name TEXT NOT NULL, original_name TEXT NOT NULL DEFAULT '',
    width INTEGER, height INTEGER, created_at TEXT NOT NULL
  );
  -- Suppressions mémorisées : serviront à propager les effacements lors de la future synchronisation
  CREATE TABLE tombstones (
    table_name TEXT NOT NULL, row_id TEXT NOT NULL, inspection_id TEXT NOT NULL, deleted_at TEXT NOT NULL,
    PRIMARY KEY (table_name, row_id)
  );
  CREATE INDEX idx_cells_insp ON cells(inspection_id);
  CREATE INDEX idx_aisles_insp ON aisles(inspection_id);
  CREATE INDEX idx_positions_insp ON positions(inspection_id);
  CREATE INDEX idx_levels_insp ON levels(inspection_id);
  CREATE INDEX idx_slots_insp ON slot_marks(inspection_id);
  CREATE INDEX idx_findings_insp ON findings(inspection_id);
  CREATE INDEX idx_checklist_insp ON checklist_items(inspection_id);
  CREATE INDEX idx_materials_insp ON materials(inspection_id);
  CREATE INDEX idx_parts_insp ON part_overrides(inspection_id);
  CREATE INDEX idx_photos_insp ON photos(inspection_id);
  `,
  /* 2 : version navigateur, où les photos sont gardées en base faute de système de fichiers */ `
  ALTER TABLE photos ADD COLUMN data_uri TEXT;
  `,
  /* 3 : nombre de niveaux propre à une cellule ou à une allée (NULL = celui du niveau au-dessus) */ `
  ALTER TABLE cells ADD COLUMN levels INTEGER;
  ALTER TABLE aisles ADD COLUMN levels INTEGER;
  `,
  /* 4 : nombre de niveaux propre à une travée (NULL = celui de son allée) */ `
  ALTER TABLE positions ADD COLUMN levels INTEGER;
  `,
  /*
   * 5 : synchronisation avec Supabase.
   * outbox : lignes modifiées sur cet appareil et pas encore envoyées (op 'upsert' ou 'delete').
   * sync_state : curseurs de réception par table et compte connecté.
   * photos.synced : 1 quand le fichier est dans le stockage en ligne.
   */ `
  CREATE TABLE outbox (
    seq INTEGER PRIMARY KEY AUTOINCREMENT, table_name TEXT NOT NULL, row_id TEXT NOT NULL, inspection_id TEXT NOT NULL, op TEXT NOT NULL
  );
  CREATE INDEX idx_outbox_row ON outbox(table_name, row_id);
  CREATE TABLE sync_state (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
  ALTER TABLE photos ADD COLUMN synced INTEGER NOT NULL DEFAULT 0;
  `,
];
