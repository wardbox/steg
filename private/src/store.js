// Entries and their search index, in one SQLite file on this computer.
import { createHash } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const PAGE = 30

export function openStore(file) {
  if (file !== ':memory:')
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(file)
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA secure_delete = ON;
    CREATE TABLE IF NOT EXISTS entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      day TEXT NOT NULL,
      text TEXT NOT NULL,
      hash TEXT NOT NULL UNIQUE,
      indexed INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS entries_day ON entries (day DESC, id DESC);
    CREATE TABLE IF NOT EXISTS pieces (
      id INTEGER PRIMARY KEY,
      entryId INTEGER NOT NULL REFERENCES entries (id) ON DELETE CASCADE,
      position INTEGER NOT NULL,
      text TEXT NOT NULL,
      vector BLOB NOT NULL
    );
    CREATE INDEX IF NOT EXISTS pieces_entry ON pieces (entryId);
  `)
  const hash = (day, text) =>
    createHash('sha256').update(`${day}\n${text}`).digest('hex')
  const sql = {
    add: db.prepare(
      'INSERT OR IGNORE INTO entries (day, text, hash) VALUES (?, ?, ?)',
    ),
    get: db.prepare('SELECT id, day, text FROM entries WHERE id = ?'),
    first: db.prepare(
      'SELECT id, day, text FROM entries ORDER BY day DESC, id DESC LIMIT ?',
    ),
    before: db.prepare(
      'SELECT id, day, text FROM entries WHERE (day, id) < (?, ?) ORDER BY day DESC, id DESC LIMIT ?',
    ),
    update: db.prepare(
      'UPDATE entries SET day = ?, text = ?, hash = ?, indexed = 0 WHERE id = ?',
    ),
    remove: db.prepare('DELETE FROM entries WHERE id = ?'),
    waiting: db.prepare('SELECT count(*) AS n FROM entries WHERE indexed = 0'),
    next: db.prepare(
      'SELECT id, day, text FROM entries WHERE indexed = 0 ORDER BY day DESC, id DESC LIMIT 1',
    ),
    clearPieces: db.prepare('DELETE FROM pieces WHERE entryId = ?'),
    addPiece: db.prepare(
      'INSERT INTO pieces (entryId, position, text, vector) VALUES (?, ?, ?, ?)',
    ),
    markIndexed: db.prepare(
      'UPDATE entries SET indexed = 1 WHERE id = ? AND hash = ?',
    ),
    pieces: db.prepare(`
      SELECT p.entryId, p.text, p.vector, e.day FROM pieces p
      JOIN entries e ON e.id = p.entryId ORDER BY e.day, e.id, p.position
    `),
  }
  let version = 0

  const transaction = work => {
    db.exec('BEGIN')
    try {
      const result = work()
      db.exec('COMMIT')
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  return {
    /** Adds entries, leaving out any already here word for word on the same day. */
    add(entries) {
      return transaction(() => {
        const ids = []
        for (const { day, text } of entries) {
          const { changes, lastInsertRowid } = sql.add.run(
            day,
            text,
            hash(day, text),
          )
          if (changes) ids.push(Number(lastInsertRowid))
        }
        return ids
      })
    },
    get: id => sql.get.get(id),
    list(before) {
      const rows = before
        ? sql.before.all(before.day, before.id, PAGE + 1)
        : sql.first.all(PAGE + 1)
      return { entries: rows.slice(0, PAGE), more: rows.length > PAGE }
    },
    update(id, { day, text }) {
      version++
      return transaction(() => {
        sql.clearPieces.run(id)
        return sql.update.run(day, text, hash(day, text), id).changes > 0
      })
    },
    remove(id) {
      version++
      return sql.remove.run(id).changes > 0
    },
    waiting: () => sql.waiting.get().n,
    nextToIndex: () => sql.next.get(),
    /** Saves an entry's pieces, unless the entry changed while they were being made. */
    saveIndex({ id, day, text }, pieces) {
      transaction(() => {
        if (!sql.markIndexed.run(id, hash(day, text)).changes) return
        sql.clearPieces.run(id)
        pieces.forEach((piece, position) =>
          sql.addPiece.run(
            id,
            position,
            piece.text,
            Buffer.from(piece.vector.buffer),
          ),
        )
      })
      version++
    },
    get version() {
      return version
    },
    pieces: () =>
      sql.pieces.all().map(({ vector, ...piece }) => ({
        ...piece,
        vector: new Float32Array(
          vector.buffer,
          vector.byteOffset,
          vector.length / 4,
        ),
      })),
    close: () => db.close(),
  }
}
