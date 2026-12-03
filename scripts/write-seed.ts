import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defaultSettings } from '../src/data/mock.ts'
import { seedCatalog } from '../src/lib/catalog.ts'
import { emitSeedSql } from '../src/lib/databaseMap.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
writeFileSync(join(root, 'supabase', 'seed.sql'), emitSeedSql(seedCatalog(), defaultSettings))
