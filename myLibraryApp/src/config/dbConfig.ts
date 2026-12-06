/**
 * Build-time database initialization configuration.
 *
 * Set EXPO_PUBLIC_SEED_DB=empty to build with an empty initial database.
 * Default ('existing') seeds the SQLite database from assets/seed_data.json on first launch.
 */
export const DB_NAME = 'mylibrary.db';

export const DB_CONFIG = {
  seedMode: (process.env.EXPO_PUBLIC_SEED_DB === 'empty' ? 'empty' : 'existing') as
    | 'existing'
    | 'empty',
  currentSchemaVersion: 5,
};
