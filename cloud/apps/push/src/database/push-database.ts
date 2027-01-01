import {
  openCloudDatabase,
  openInMemoryCloudDatabase,
  type CloudDatabase,
  type OpenCloudDatabaseInput
} from '@orca-cloud/cloud-database/cloud-database'
import { POSTGRES_QUEUE_HEAD_SCHEMA, SQLITE_QUEUE_HEAD_SCHEMA } from './durable-push-schema.js'
import { pushSchemaStatements } from './push-schema.js'

// Past it writes fail until the sweeps free space, instead of filling the host's disk.
const SQLITE_MAX_BYTES = 512 * 1024 * 1024

export async function openPushDatabase(
  input: Omit<OpenCloudDatabaseInput, 'service' | 'schemaStatements' | 'onlineSchemaStatements'>
): Promise<CloudDatabase> {
  const database = await openCloudDatabase({
    // Skip the receipt column lock on PostgreSQL after the first gateway migrates.
    migrationOwner: {},
    ...input,
    service: 'push',
    schemaStatements: input.databaseUrl
      ? pushSchemaStatements()
      : [...pushSchemaStatements(), ...SQLITE_QUEUE_HEAD_SCHEMA],
    onlineSchemaStatements: POSTGRES_QUEUE_HEAD_SCHEMA
  })
  if (database.dialect === 'sqlite') {
    const [page] = await database.query('SELECT page_size FROM pragma_page_size')
    const pages = Math.floor(SQLITE_MAX_BYTES / Number(page?.page_size))
    await database.query(`PRAGMA max_page_count = ${pages}`)
  }
  return database
}

export async function openInMemoryPushDatabase(): Promise<CloudDatabase> {
  return await openInMemoryCloudDatabase([...pushSchemaStatements(), ...SQLITE_QUEUE_HEAD_SCHEMA])
}
