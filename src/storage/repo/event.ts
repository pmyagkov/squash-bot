import { nanoid } from 'nanoid'
import { db } from '~/storage/db'
import { events, eventParticipants } from '~/storage/db/schema'
import { eq, isNull, isNotNull, and } from 'drizzle-orm'
import type { Event, EventStatus } from '~/types'

const EVENT_STATUSES: EventStatus[] = [
  'created',
  'announced',
  'cancelled',
  'finished',
  'finalized',
  'paid',
]

export class EventRepo {
  async getEvents(): Promise<Event[]> {
    const results = await db.select().from(events).where(isNull(events.deletedAt))
    return results.map(this.toDomain)
  }

  async findById(id: string): Promise<Event | undefined> {
    const result = await db.query.events.findFirst({
      where: and(eq(events.id, id), isNull(events.deletedAt)),
    })
    return result ? this.toDomain(result) : undefined
  }

  async findByIdIncludingDeleted(id: string): Promise<Event | undefined> {
    const result = await db.query.events.findFirst({
      where: eq(events.id, id),
    })
    return result ? this.toDomain(result) : undefined
  }

  async getDeletedEvents(): Promise<Event[]> {
    const results = await db.select().from(events).where(isNotNull(events.deletedAt))
    return results.map(this.toDomain)
  }

  async findByMessageId(messageId: string): Promise<Event | undefined> {
    const result = await db.query.events.findFirst({
      where: eq(events.telegramMessageId, messageId),
    })
    return result ? this.toDomain(result) : undefined
  }

  async createEvent(data: {
    scaffoldId?: string
    datetime: Date
    courts: number
    status?: EventStatus
    ownerId: string
    collectorId?: string
    isPrivate?: boolean
    creatorParticipantId?: string
  }): Promise<Event> {
    const id = `ev_${nanoid(8)}`
    const status = data.status || 'created'

    // Validate status
    if (!EVENT_STATUSES.includes(status)) {
      throw new Error(`Invalid status: ${status}. Valid values: ${EVENT_STATUSES.join(', ')}`)
    }

    const values = {
      id,
      scaffoldId: data.scaffoldId ?? null,
      datetime: data.datetime,
      courts: data.courts,
      status,
      ownerId: data.ownerId,
      collectorId: data.collectorId ?? null,
      isPrivate: data.isPrivate ?? false,
    }
    if (!data.creatorParticipantId) {
      const [event] = await db.insert(events).values(values).returning()
      return this.toDomain(event)
    }

    // The scheduler must never see a new manual draft without its creator.
    const seat = {
      eventId: id,
      participantId: data.creatorParticipantId,
      status: 'in',
      participations: 1,
    }
    const event = await db.transaction<typeof events.$inferSelect>((tx) => {
      const draft = tx.insert(events).values(values).returning()
      const signup = tx.insert(eventParticipants).values(seat)
      // better-sqlite3 requires a synchronous transaction callback.
      if (
        'get' in draft &&
        typeof draft.get === 'function' &&
        'run' in signup &&
        typeof signup.run === 'function'
      ) {
        const row = draft.get()
        signup.run()
        return row
      }
      return draft.then(async ([row]) => {
        await signup
        return row
      })
    })
    return this.toDomain(event)
  }

  async remove(id: string): Promise<void> {
    await db.update(events).set({ deletedAt: new Date() }).where(eq(events.id, id))
  }

  async restore(id: string): Promise<Event> {
    const [event] = await db
      .update(events)
      .set({ deletedAt: null })
      .where(eq(events.id, id))
      .returning()

    return this.toDomain(event)
  }

  async updateEvent(
    id: string,
    updates: {
      status?: EventStatus
      telegramMessageId?: string
      paymentMessageId?: string
      courts?: number
      ownerId?: string
      datetime?: Date
      isPrivate?: boolean
      telegramChatId?: string
    }
  ): Promise<Event> {
    // Validate status if provided
    if (updates.status && !EVENT_STATUSES.includes(updates.status)) {
      throw new Error(`Invalid status: ${updates.status}`)
    }

    const [event] = await db
      .update(events)
      .set({
        ...(updates.status !== undefined && { status: updates.status }),
        ...(updates.telegramMessageId !== undefined && {
          telegramMessageId: updates.telegramMessageId,
        }),
        ...(updates.paymentMessageId !== undefined && {
          paymentMessageId: updates.paymentMessageId,
        }),
        ...(updates.courts !== undefined && { courts: updates.courts }),
        ...(updates.ownerId !== undefined && { ownerId: updates.ownerId }),
        ...(updates.datetime !== undefined && { datetime: updates.datetime }),
        ...(updates.isPrivate !== undefined && { isPrivate: updates.isPrivate }),
        ...(updates.telegramChatId !== undefined && { telegramChatId: updates.telegramChatId }),
      })
      .where(eq(events.id, id))
      .returning()

    if (!event) {
      throw new Error(`Event ${id} not found`)
    }

    return this.toDomain(event)
  }

  private toDomain(row: typeof events.$inferSelect): Event {
    return {
      id: row.id,
      scaffoldId: row.scaffoldId ?? undefined,
      datetime: row.datetime,
      courts: row.courts,
      status: row.status as EventStatus,
      telegramMessageId: row.telegramMessageId ?? undefined,
      paymentMessageId: row.paymentMessageId ?? undefined,
      ownerId: row.ownerId,
      collectorId: row.collectorId ?? undefined,
      isPrivate: row.isPrivate,
      telegramChatId: row.telegramChatId ?? undefined,
      deletedAt: row.deletedAt ?? undefined,
    }
  }
}
