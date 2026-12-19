// Persistence. The database is the source of truth when DATABASE_URL is
// set (Neon on Vercel, or any Postgres). With no URL, the same methods
// write .data/store.json so the app still runs on a laptop. Route handlers
// import getStore() and do not care which one they got.
//
// One person can keep three named cities. Each city has its own runs and
// its own last_synced_at. The browser cookie is still only the user id.
// The active flag is which of the three is on screen.
//
// Runtime queries use the pooled DATABASE_URL. The tables are created by
// scripts/migrate.mjs during the Vercel build, not on each request.
// CREATE TABLE IF NOT EXISTS still emits a Postgres NOTICE when the table
// is already there, and those notices were showing up on every /api/session.
// A laptop with a new DATABASE_URL still runs `npm run migrate` once.
// A city code is five digits stored on the save. Another browser that
// types the code can look at that city. It cannot delete it, change its
// race day, or write runs into it. Reset on that phone only clears the
// guest pointer. Their Strava login stays their own.
//
// Best efforts are cached by Strava activity id, not by the city. The
// summary list Log run stores does not include them. A later detail
// request writes the five distances once, and a city-code visitor reads
// that cache without a Strava token of their own.
//
// addActivities writes a batch in one step. Postgres used to INSERT one
// row per query, so eight new runs were eight round trips. The file
// store already appended the list in one write. Both stores now skip a
// missing Strava id, an id this city already has, and a duplicate later
// in the same batch, so a laptop file and Neon keep the same rows.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import postgres from "postgres";
import { takeCityCode } from "./cityCode.js";
import { callerOwns } from "./ownership.js";
import { postgresOptions, runtimeUrl } from "./pgClient.mjs";
import { SaveRejected, cleanName, planCreate } from "./saves.js";

function empty() {
  return {
    users: {},
    tokens: {},
    activities: {},
    saves: {},
    access: {},
    guest: {},
    attempts: {},
    efforts: {},
    stravaReads: [],
  };
}

// Shared by the file store and Postgres so a batch keeps the same rows
// on a laptop and on Neon. The first copy of a new Strava id wins.
export function pickNewActivities(existingIds, rows) {
  const have = new Set([...(existingIds || [])].map((id) => String(id)));
  const fresh = [];
  for (const row of rows || []) {
    const id = row?.stravaId != null && row.stravaId !== "" ? String(row.stravaId) : "";
    if (!id || have.has(id)) continue;
    have.add(id);
    fresh.push(row);
  }
  return fresh;
}

// Postgres caps a statement at 65534 parameters. Each activity uses ten,
// so a chunk stays well under that even on a first-history pull.
const ACTIVITY_INSERT_CHUNK = 400;
const ACTIVITY_INSERT_COLUMNS = [
  "save_id",
  "user_id",
  "strava_id",
  "type",
  "activity_date",
  "miles",
  "moving_seconds",
  "title",
  "seq",
  "start_local",
];

// efforts is JSON text in Postgres and an array in the file. A broken
// value is treated as "not cached" so the next open can ask Strava again
// instead of freezing a bad parse as an empty record list.
function parseStoredEfforts(value) {
  try {
    const raw = typeof value === "string" ? JSON.parse(value) : value;
    return Array.isArray(raw) ? raw : null;
  } catch {
    return null;
  }
}

function validCode(value) {
  return /^\d{5}$/.test(value || "") ? value : null;
}

function jsonPath() {
  return process.env.CITY_STORE_PATH || path.join(process.cwd(), ".data", "store.json");
}

// Older laptop files stored one object under the user id, and the runs
// under that same id. A named save uses the user id as its id so those
// runs still belong to it. New cities get their own id.
function readSaves(data, userId) {
  const raw = data.saves?.[userId];
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.map((save) => ({ ...save, code: validCode(save.code), ownerId: userId }));
  }
  if (raw.city) {
    return [
      {
        id: raw.id || userId,
        name: cleanName(raw.name) || cleanName(raw.city) || "Denver",
        slot: raw.slot || 1,
        active: raw.active !== false,
        // A save written before themes existed, or a row with a blank city,
        // is Denver. Austin is stored only when the person picked it.
        city: raw.city || "Denver",
        startMode: raw.startMode,
        startDate: raw.startDate || null,
        lastSyncedAt: raw.lastSyncedAt || null,
        demo: Boolean(raw.demo),
        raceDate: raw.raceDate || null,
        raceName: raw.raceName || null,
        code: validCode(raw.code),
        createdAt: raw.createdAt || new Date().toISOString(),
        ownerId: userId,
      },
    ];
  }
  return [];
}

function writeSaves(data, userId, saves) {
  // ownerId is only for this process. The file stores the city, not a copy
  // of whoever happened to open it.
  data.saves[userId] = saves.map(({ ownerId, ...save }) => save);
}

function needsCode(data) {
  for (const userId of Object.keys(data.saves || {})) {
    if (readSaves(data, userId).some((save) => !save.code)) return true;
  }
  return false;
}

function assignMissingCodes(data) {
  const groups = [];
  const used = new Set();
  for (const userId of Object.keys(data.saves || {})) {
    const saves = readSaves(data, userId);
    groups.push([userId, saves]);
    for (const save of saves) if (save.code) used.add(save.code);
  }
  let changed = false;
  for (const [, saves] of groups) {
    for (const save of saves) {
      if (save.code) continue;
      const code = takeCityCode(used);
      if (!code) throw new SaveRejected("Could not assign a city code.", 500);
      save.code = code;
      changed = true;
    }
  }
  if (changed) {
    for (const [userId, saves] of groups) writeSaves(data, userId, saves);
  }
}

function findSave(data, saveId) {
  for (const userId of Object.keys(data.saves || {})) {
    const save = readSaves(data, userId).find((row) => row.id === saveId);
    if (save) return save;
  }
  return null;
}

function findByCode(data, code) {
  for (const userId of Object.keys(data.saves || {})) {
    const save = readSaves(data, userId).find((row) => row.code === code);
    if (save) return save;
  }
  return null;
}

function canPlay(data, userId, save) {
  if (!save) return false;
  if (save.ownerId === userId) return true;
  return Boolean(data.access?.[userId]?.[save.id]);
}

// The owner syncs from the city's clock. A guest syncs from their own,
// so opening a shared city does not skip the owner's un-synced runs.
function viewSave(data, userId, save) {
  if (!save) return null;
  const copy = { ...save };
  if (save.ownerId !== userId) {
    copy.lastSyncedAt = data.access?.[userId]?.[save.id]?.lastSyncedAt || null;
  }
  return copy;
}

function playingSave(data, userId) {
  const pointer = data.guest?.[userId];
  if (pointer) {
    const save = findSave(data, pointer);
    if (canPlay(data, userId, save)) return viewSave(data, userId, save);
  }
  return readSaves(data, userId).find((save) => save.active) || null;
}

function createJsonStore() {
  let queue = Promise.resolve();
  const file = jsonPath();

  async function read() {
    try {
      const data = JSON.parse(await readFile(file, "utf8"));
      data.users ||= {};
      data.tokens ||= {};
      data.activities ||= {};
      data.saves ||= {};
      data.efforts ||= {};
      data.stravaReads ||= [];
      return data;
    } catch {
      return empty();
    }
  }

  function update(mutator) {
    const run = queue.then(async () => {
      const data = await read();
      const result = await mutator(data);
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, JSON.stringify(data, null, 2));
      return result;
    });
    queue = run.then(
      () => {},
      () => {},
    );
    return run;
  }

  return {
    kind: "file",
    async ensureUser(id) {
      return update((data) => {
        data.users[id] = data.users[id] || { id, stravaAthleteId: null, createdAt: new Date().toISOString() };
        return data.users[id];
      });
    },
    async listSaves(userId) {
      let data = await read();
      if (needsCode(data)) {
        await update((next) => assignMissingCodes(next));
        data = await read();
      }
      return readSaves(data, userId).sort((a, b) => a.slot - b.slot);
    },
    async getSave(userId) {
      let data = await read();
      if (needsCode(data)) {
        await update((next) => assignMissingCodes(next));
        data = await read();
      }
      return playingSave(data, userId);
    },
    async setActive(userId, saveId) {
      return update((data) => {
        const saves = readSaves(data, userId);
        const target = saves.find((save) => save.id === saveId);
        if (!target) return null;
        for (const save of saves) save.active = save.id === saveId;
        writeSaves(data, userId, saves);
        if (data.guest) delete data.guest[userId];
        return target;
      });
    },
    async claimCode(userId, code) {
      return update((data) => {
        assignMissingCodes(data);
        const found = findByCode(data, code);
        if (!found) return null;
        if (found.ownerId === userId) {
          if (data.guest) delete data.guest[userId];
          const saves = readSaves(data, userId);
          for (const save of saves) save.active = save.id === found.id;
          writeSaves(data, userId, saves);
          return saves.find((save) => save.id === found.id) || null;
        }
        data.access ||= {};
        data.access[userId] ||= {};
        data.access[userId][found.id] ||= { lastSyncedAt: null };
        data.guest ||= {};
        data.guest[userId] = found.id;
        return viewSave(data, userId, found);
      });
    },
    async getCodeAttempt(key) {
      const data = await read();
      return data.attempts?.[key] || null;
    },
    async setCodeAttempt(key, state) {
      return update((data) => {
        data.attempts ||= {};
        data.attempts[key] = state;
        return state;
      });
    },
    async createSave(userId, input) {
      return update((data) => {
        assignMissingCodes(data);
        const saves = readSaves(data, userId);
        const plan = planCreate(saves, input);
        const kept = plan.replaceId ? saves.filter((save) => save.id !== plan.replaceId) : saves;
        if (plan.replaceId) delete data.activities[plan.replaceId];
        for (const save of kept) save.active = false;
        const used = new Set();
        for (const ownerId of Object.keys(data.saves || {})) {
          for (const save of readSaves(data, ownerId)) {
            if (save.code && save.id !== plan.replaceId) used.add(save.code);
          }
        }
        const code = takeCityCode(used);
        if (!code) throw new SaveRejected("Could not assign a city code.", 500);
        const save = {
          id: crypto.randomUUID(),
          name: plan.name,
          slot: plan.slot,
          active: true,
          city: input.city,
          startMode: input.startMode,
          startDate: input.startDate || null,
          lastSyncedAt: input.lastSyncedAt || null,
          demo: Boolean(input.demo),
          raceDate: input.raceDate || null,
          raceName: input.raceName || null,
          code,
          createdAt: new Date().toISOString(),
          ownerId: userId,
        };
        kept.push(save);
        writeSaves(data, userId, kept);
        if (data.guest) delete data.guest[userId];
        return save;
      });
    },
    async saveCity(userId, save) {
      return update((data) => {
        const found = findSave(data, save.id);
        if (!found) return null;
        if (!callerOwns(found, userId)) {
          if (!canPlay(data, userId, found)) return null;
          // Why: race day, the name, and the theme belong to the owner.
          // A guest only moves their own sync clock, on the access row.
          data.access ||= {};
          data.access[userId] ||= {};
          data.access[userId][save.id] = {
            ...(data.access[userId][save.id] || {}),
            lastSyncedAt: save.lastSyncedAt || null,
          };
          return viewSave(data, userId, found);
        }
        const saves = readSaves(data, found.ownerId);
        const index = saves.findIndex((row) => row.id === save.id);
        if (index < 0) return null;
        // Slot, code, and active stay as they are. A race-day edit or a
        // sync timestamp must not open a second "playing" city.
        saves[index] = {
          ...saves[index],
          name: cleanName(save.name) || saves[index].name,
          city: save.city,
          startMode: save.startMode,
          startDate: save.startDate || null,
          lastSyncedAt: save.lastSyncedAt || null,
          demo: Boolean(save.demo),
          raceDate: save.raceDate || null,
          raceName: save.raceName || null,
          code: saves[index].code,
        };
        writeSaves(data, found.ownerId, saves);
        return viewSave(data, userId, { ...saves[index], ownerId: found.ownerId });
      });
    },
    async clearCity(userId, saveId) {
      return update((data) => {
        const save = findSave(data, saveId);
        if (!save) return;
        if (!callerOwns(save, userId)) {
          // Why: reset used to delete the owner's city when a guest had
          // the code. A guest only stops playing it. The runs stay.
          if (data.guest?.[userId] === saveId) delete data.guest[userId];
          return;
        }
        const saves = readSaves(data, save.ownerId).filter((row) => row.id !== saveId);
        writeSaves(data, save.ownerId, saves);
        delete data.activities[saveId];
        for (const uid of Object.keys(data.guest || {})) {
          if (data.guest[uid] === saveId) delete data.guest[uid];
        }
        for (const uid of Object.keys(data.access || {})) {
          if (data.access[uid]) delete data.access[uid][saveId];
        }
      });
    },
    async listActivities(saveId) {
      const data = await read();
      return data.activities[saveId] || [];
    },
    async addActivities(userId, saveId, rows) {
      return update((data) => {
        // Runs are stored under the city id. Only the owner may add one.
        // A guest used to be allowed, and Log run then imported that
        // phone's Strava history into the owner's skyline.
        const save = findSave(data, saveId);
        if (!callerOwns(save, userId)) return [];
        const existing = data.activities[saveId] || [];
        const fresh = pickNewActivities(
          existing.map((a) => a.stravaId),
          rows,
        );
        data.activities[saveId] = [...existing, ...fresh];
        return fresh;
      });
    },
    async getEfforts(ids) {
      const data = await read();
      const out = {};
      for (const id of ids) {
        const key = String(id);
        const row = data.efforts?.[key];
        if (!row) continue;
        const efforts = parseStoredEfforts(row.efforts);
        if (!efforts) continue;
        out[key] = { efforts, fetchedAt: row.fetchedAt || null };
      }
      return out;
    },
    async saveEffort(stravaId, efforts) {
      const key = String(stravaId || "");
      if (!key) return;
      return update((data) => {
        data.efforts ||= {};
        data.efforts[key] = {
          efforts: Array.isArray(efforts) ? efforts : [],
          fetchedAt: new Date().toISOString(),
        };
      });
    },
    async listReadStamps(sinceMs) {
      const data = await read();
      const since = Number(sinceMs) || 0;
      return (data.stravaReads || [])
        .map((stamp) => new Date(stamp).getTime())
        .filter((stamp) => Number.isFinite(stamp) && stamp >= since);
    },
    async recordRead(at = new Date()) {
      return update((data) => {
        const when = new Date(at);
        const keepAfter = when.getTime() - 26 * 60 * 60 * 1000;
        data.stravaReads = [
          ...(data.stravaReads || []).filter((stamp) => new Date(stamp).getTime() >= keepAfter),
          when.toISOString(),
        ];
      });
    },
    async getTokens(userId) {
      const data = await read();
      return data.tokens[userId] || null;
    },
    async saveTokens(userId, tokens) {
      return update((data) => {
        data.tokens[userId] = tokens;
        if (tokens.athleteId) data.users[userId].stravaAthleteId = tokens.athleteId;
        return tokens;
      });
    },
  };
}

let sqlSingleton;

function sqlClient() {
  if (!sqlSingleton) {
    const url = runtimeUrl();
    sqlSingleton = postgres(url, postgresOptions(url));
  }
  return sqlSingleton;
}

// Used by /api/health. A failure is reported as flags, not as the driver's
// message, because that message can contain the host or the URL.
export async function checkDatabase() {
  if (!runtimeUrl()) return { reachable: false, schemaReady: false };
  try {
    const sql = sqlClient();
    const [row] = await sql`SELECT to_regclass('public.city_saves') AS ready`;
    return { reachable: true, schemaReady: Boolean(row?.ready) };
  } catch {
    return { reachable: false, schemaReady: false };
  }
}

function rowToActivity(r) {
  return {
    stravaId: r.strava_id,
    type: r.type,
    date: r.activity_date,
    miles: Number(r.miles),
    seconds: r.moving_seconds,
    title: r.title,
    seq: Number(r.seq),
    // Empty on rows saved before this column existed. An unknown clock
    // is not an early run. Midnight would unlock the bakery by accident.
    startLocal: r.start_local || "",
  };
}

function rowToSave(row, viewerId = null, guestSynced = undefined) {
  const ownerId = row.user_id;
  const asGuest = Boolean(viewerId && viewerId !== ownerId);
  return {
    id: row.save_id,
    ownerId,
    name: row.name,
    slot: Number(row.slot),
    active: Boolean(row.active),
    city: row.city || "Denver",
    startMode: row.start_mode,
    startDate: row.start_date,
    lastSyncedAt: asGuest
      ? guestSynced
        ? new Date(guestSynced).toISOString()
        : null
      : row.last_synced_at
        ? new Date(row.last_synced_at).toISOString()
        : null,
    demo: row.demo,
    raceDate: row.race_date || null,
    raceName: row.race_name || null,
    code: row.code || null,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

function isCodeCollision(error) {
  return error?.code === "23505" && /code/i.test(`${error.constraint_name || ""} ${error.constraint || ""} ${error.message || ""}`);
}

function createPostgresStore() {
  const sql = sqlClient();
  return {
    kind: "postgres",
    async ensureUser(id) {
      await sql`INSERT INTO users (id) VALUES (${id}) ON CONFLICT (id) DO NOTHING`;
      const [row] = await sql`SELECT id, strava_athlete_id, created_at FROM users WHERE id = ${id}`;
      return { id: row.id, stravaAthleteId: row.strava_athlete_id, createdAt: row.created_at };
    },
    async listSaves(userId) {
      const rows = await sql`SELECT * FROM city_saves WHERE user_id = ${userId} ORDER BY slot`;
      return rows.map(rowToSave);
    },
    async hasAccess(userId, saveId) {
      const [row] = await sql`
        SELECT 1 AS ok FROM city_access WHERE user_id = ${userId} AND save_id = ${saveId}
      `;
      return Boolean(row);
    },
    async getSave(userId) {
      const [user] = await sql`SELECT playing_save_id FROM users WHERE id = ${userId}`;
      if (user?.playing_save_id) {
        const [shared] = await sql`
          SELECT s.*, a.last_synced_at AS guest_synced
          FROM city_saves s
          LEFT JOIN city_access a ON a.save_id = s.save_id AND a.user_id = ${userId}
          WHERE s.save_id = ${user.playing_save_id}
            AND (s.user_id = ${userId} OR a.user_id IS NOT NULL)
        `;
        if (shared) return rowToSave(shared, userId, shared.guest_synced);
      }
      const [row] = await sql`
        SELECT * FROM city_saves
        WHERE user_id = ${userId} AND active = TRUE
        ORDER BY slot
        LIMIT 1
      `;
      return row ? rowToSave(row, userId) : null;
    },
    async setActive(userId, saveId) {
      return sql.begin(async (tx) => {
        const [found] = await tx`
          SELECT * FROM city_saves WHERE user_id = ${userId} AND save_id = ${saveId}
        `;
        if (!found) return null;
        // Clear first. The unique index allows only one active city, so
        // setting the new one true while the old one is still true fails.
        await tx`UPDATE city_saves SET active = FALSE WHERE user_id = ${userId}`;
        await tx`
          UPDATE city_saves SET active = TRUE
          WHERE user_id = ${userId} AND save_id = ${saveId}
        `;
        await tx`UPDATE users SET playing_save_id = NULL WHERE id = ${userId}`;
        return rowToSave({ ...found, active: true }, userId);
      });
    },
    async claimCode(userId, code) {
      const [row] = await sql`SELECT * FROM city_saves WHERE code = ${code}`;
      if (!row) return null;
      if (row.user_id === userId) {
        await sql`UPDATE users SET playing_save_id = NULL WHERE id = ${userId}`;
        return this.setActive(userId, row.save_id);
      }
      await sql`
        INSERT INTO city_access (user_id, save_id)
        VALUES (${userId}, ${row.save_id})
        ON CONFLICT (user_id, save_id) DO NOTHING
      `;
      await sql`UPDATE users SET playing_save_id = ${row.save_id} WHERE id = ${userId}`;
      const [access] = await sql`
        SELECT last_synced_at FROM city_access WHERE user_id = ${userId} AND save_id = ${row.save_id}
      `;
      return rowToSave(row, userId, access?.last_synced_at || null);
    },
    async getCodeAttempt(key) {
      const [row] = await sql`SELECT * FROM code_attempts WHERE attempt_key = ${key}`;
      if (!row) return null;
      return {
        failures: row.failures,
        windowStart: new Date(row.window_started).getTime(),
        lockedUntil: row.locked_until ? new Date(row.locked_until).getTime() : 0,
      };
    },
    async setCodeAttempt(key, state) {
      const locked = state.lockedUntil ? new Date(state.lockedUntil).toISOString() : null;
      await sql`
        INSERT INTO code_attempts (attempt_key, failures, window_started, locked_until)
        VALUES (${key}, ${state.failures}, ${new Date(state.windowStart).toISOString()}, ${locked})
        ON CONFLICT (attempt_key) DO UPDATE SET
          failures = EXCLUDED.failures,
          window_started = EXCLUDED.window_started,
          locked_until = EXCLUDED.locked_until
      `;
      return state;
    },
    async createSave(userId, input) {
      const existing = await this.listSaves(userId);
      const plan = planCreate(existing, input);
      for (let attempt = 0; attempt < 8; attempt += 1) {
        const code = takeCityCode(new Set());
        if (!code) throw new SaveRejected("Could not assign a city code.", 500);
        try {
          return await sql.begin(async (tx) => {
            if (plan.replaceId) {
              await tx`DELETE FROM city_saves WHERE user_id = ${userId} AND save_id = ${plan.replaceId}`;
            }
            await tx`UPDATE city_saves SET active = FALSE WHERE user_id = ${userId}`;
            await tx`UPDATE users SET playing_save_id = NULL WHERE id = ${userId}`;
            const id = crypto.randomUUID();
            const [row] = await tx`
              INSERT INTO city_saves (
                save_id, user_id, slot, name, active, city, start_mode, start_date,
                last_synced_at, demo, race_date, race_name, code
              ) VALUES (
                ${id}, ${userId}, ${plan.slot}, ${plan.name}, TRUE, ${input.city},
                ${input.startMode}, ${input.startDate || null}, ${input.lastSyncedAt || null},
                ${Boolean(input.demo)}, ${input.raceDate || null}, ${input.raceName || null},
                ${code}
              )
              RETURNING *
            `;
            return rowToSave(row, userId);
          });
        } catch (error) {
          // Another city grabbed this code between the roll and the insert.
          // The slot collision is a real conflict and is not retried here.
          if (isCodeCollision(error)) continue;
          throw error;
        }
      }
      throw new SaveRejected("Could not assign a city code.", 500);
    },
    async saveCity(userId, save) {
      const [existing] = await sql`SELECT * FROM city_saves WHERE save_id = ${save.id}`;
      if (!existing) return null;
      const isOwner = existing.user_id === userId;
      if (!isOwner) {
        if (!(await this.hasAccess(userId, save.id))) return null;
        // Why: same rule as the file store. A guest must not write the
        // owner's race day, name, or theme. Only their sync clock moves.
        await sql`
          UPDATE city_access SET last_synced_at = ${save.lastSyncedAt || null}
          WHERE user_id = ${userId} AND save_id = ${save.id}
        `;
        return rowToSave(existing, userId, save.lastSyncedAt || null);
      }
      const [row] = await sql`
        UPDATE city_saves SET
          name = ${cleanName(save.name) || save.name},
          city = ${save.city},
          start_mode = ${save.startMode},
          start_date = ${save.startDate || null},
          last_synced_at = ${save.lastSyncedAt || null},
          demo = ${Boolean(save.demo)},
          race_date = ${save.raceDate || null},
          race_name = ${save.raceName || null}
        WHERE save_id = ${save.id}
        RETURNING *
      `;
      if (!row) return null;
      return rowToSave(row, userId);
    },
    async clearCity(userId, saveId) {
      const [existing] = await sql`SELECT user_id FROM city_saves WHERE save_id = ${saveId}`;
      if (!existing) return;
      if (existing.user_id !== userId) {
        // Why: a guest with the code used to delete the city. They only
        // stop playing it. The owner's row and its runs stay.
        await sql`
          UPDATE users SET playing_save_id = NULL
          WHERE id = ${userId} AND playing_save_id = ${saveId}
        `;
        return;
      }
      await sql`DELETE FROM city_saves WHERE save_id = ${saveId}`;
      await sql`UPDATE users SET playing_save_id = NULL WHERE playing_save_id = ${saveId}`;
    },
    async listActivities(saveId) {
      const rows = await sql`
        SELECT * FROM activities WHERE save_id = ${saveId} ORDER BY activity_date, seq
      `;
      return rows.map(rowToActivity);
    },
    async addActivities(userId, saveId, rows) {
      const [existing] = await sql`SELECT user_id FROM city_saves WHERE save_id = ${saveId}`;
      if (!existing) return [];
      // Why: only the owner adds runs. A guest's Strava pull used to land
      // on this save because access was enough.
      if (existing.user_id !== userId) return [];
      // Why: the old loop was one INSERT per run. Eight new rows were
      // eight round trips after Strava had already returned. One INSERT
      // (chunked only for the parameter cap) stores the same batch.
      const candidates = pickNewActivities([], rows);
      if (!candidates.length) return [];
      const values = candidates.map((a) => ({
        save_id: saveId,
        user_id: userId,
        strava_id: String(a.stravaId),
        type: a.type,
        activity_date: a.date,
        miles: a.miles,
        moving_seconds: Math.round(a.seconds || 0),
        title: a.title || "",
        seq: a.seq || 0,
        start_local: a.startLocal || null,
      }));
      const insertedById = new Map();
      for (let i = 0; i < values.length; i += ACTIVITY_INSERT_CHUNK) {
        const chunk = values.slice(i, i + ACTIVITY_INSERT_CHUNK);
        const inserted = await sql`
          INSERT INTO activities ${sql(chunk, ACTIVITY_INSERT_COLUMNS)}
          ON CONFLICT (save_id, strava_id) DO NOTHING
          RETURNING *
        `;
        for (const row of inserted) insertedById.set(String(row.strava_id), rowToActivity(row));
      }
      return candidates.map((a) => insertedById.get(String(a.stravaId))).filter(Boolean);
    },
    async getEfforts(ids) {
      const wanted = [...new Set(ids.map((id) => String(id)).filter(Boolean))];
      if (!wanted.length) return {};
      const rows = await sql`
        SELECT strava_id, efforts, fetched_at
        FROM activity_efforts
        WHERE strava_id IN ${sql(wanted)}
      `;
      const out = {};
      for (const row of rows) {
        const efforts = parseStoredEfforts(row.efforts);
        if (!efforts) continue;
        out[row.strava_id] = {
          efforts,
          fetchedAt: row.fetched_at ? new Date(row.fetched_at).toISOString() : null,
        };
      }
      return out;
    },
    async saveEffort(stravaId, efforts) {
      const key = String(stravaId || "");
      if (!key) return;
      const json = JSON.stringify(Array.isArray(efforts) ? efforts : []);
      await sql`
        INSERT INTO activity_efforts (strava_id, efforts, fetched_at)
        VALUES (${key}, ${json}, NOW())
        ON CONFLICT (strava_id) DO UPDATE SET
          efforts = EXCLUDED.efforts,
          fetched_at = EXCLUDED.fetched_at
      `;
    },
    async listReadStamps(sinceMs) {
      const since = new Date(Number(sinceMs) || 0).toISOString();
      const rows = await sql`
        SELECT read_at FROM strava_reads WHERE read_at >= ${since}
      `;
      return rows.map((row) => new Date(row.read_at).getTime());
    },
    async recordRead(at = new Date()) {
      const when = new Date(at).toISOString();
      await sql`INSERT INTO strava_reads (read_at) VALUES (${when})`;
      await sql`DELETE FROM strava_reads WHERE read_at < NOW() - INTERVAL '26 hours'`;
    },
    async getTokens(userId) {
      const [row] = await sql`SELECT * FROM strava_tokens WHERE user_id = ${userId}`;
      if (!row) return null;
      return {
        accessToken: row.access_token,
        refreshToken: row.refresh_token,
        expiresAt: new Date(row.expires_at).toISOString(),
        athleteId: null,
      };
    },
    async saveTokens(userId, tokens) {
      await sql`
        INSERT INTO strava_tokens (user_id, access_token, refresh_token, expires_at)
        VALUES (${userId}, ${tokens.accessToken}, ${tokens.refreshToken}, ${tokens.expiresAt})
        ON CONFLICT (user_id) DO UPDATE SET
          access_token = EXCLUDED.access_token,
          refresh_token = EXCLUDED.refresh_token,
          expires_at = EXCLUDED.expires_at
      `;
      if (tokens.athleteId) {
        await sql`UPDATE users SET strava_athlete_id = ${tokens.athleteId} WHERE id = ${userId}`;
      }
      return tokens;
    },
  };
}

let store;
export function getStore() {
  if (!store) store = runtimeUrl() ? createPostgresStore() : createJsonStore();
  return store;
}

// Tests point CITY_STORE_PATH at a temp file and call this so the next
// getStore() opens that file instead of a store created earlier.
export function resetStoreCache() {
  store = undefined;
}

export function storageKind() {
  return runtimeUrl() ? "postgres" : "file";
}
