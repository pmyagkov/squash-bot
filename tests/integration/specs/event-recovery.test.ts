import { beforeEach, describe, expect, it } from 'vitest'
import { Bot } from 'grammy'
import { createTextMessageUpdate } from '@integration/helpers/updateHelpers'
import { createCallbackQueryUpdate } from '@integration/helpers/callbackHelpers'
import { NON_ADMIN_ID } from '@integration/fixtures/testFixtures'
import { mockBot, type BotApiMock } from '@mocks'
import { createTestContainer, type TestContainer } from '../helpers/container'

const owner = { chatId: NON_ADMIN_ID, userId: NON_ADMIN_ID, username: 'player' }
const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('recover past private events', () => {
  let bot: Bot
  let api: BotApiMock
  let container: TestContainer

  beforeEach(async () => {
    bot = new Bot('test-token')
    container = createTestContainer(bot)
    container.resolve('eventBusiness').init()
    container.resolve('utilityBusiness').init()
    api = mockBot(bot)
    await bot.init()
  })

  async function create(ownerId = String(owner.userId)) {
    return container.resolve('eventRepository').createEvent({
      datetime: new Date('2024-01-01T12:00:00Z'),
      courts: 1,
      isPrivate: true,
      ownerId,
    })
  }

  async function command(text: string, format?: 'code' | 'plain') {
    const update = createTextMessageUpdate(text, owner)
    if (format && update.message && 'text' in update.message) {
      update.message.entities =
        format === 'code' ? [{ type: 'code', offset: 0, length: text.length }] : []
    }
    await bot.handleUpdate(update)
    await tick()
  }

  async function click(data: string, messageId: number) {
    await bot.handleUpdate(createCallbackQueryUpdate({ ...owner, messageId, data }))
    await tick()
  }

  it.each(['', ' private'])('joins the creator once before announcement (%s)', async (flag) => {
    await command('/event create tomorrow 19:00 1' + flag)
    const [event] = await container.resolve('eventRepository').getEvents()
    expect(event.status).toBe('created')
    const roster = () => container.resolve('participantRepository').getEventParticipants(event.id)
    expect(await roster()).toMatchObject([
      { status: 'in', participations: 1, participant: { telegramId: String(owner.userId) } },
    ])
    const confirmation = api.sendMessage.mock.calls.find(([, text]) =>
      text.includes('Event created')
    )!
    expect(confirmation[1]).not.toContain('/event announce')
    expect(confirmation[2]?.reply_markup).toMatchObject({
      inline_keyboard: [[{ text: '📢 Announce', callback_data: `event:announce:${event.id}` }]],
    })
    api.sendMessage.mockClear()
    await click(`event:announce:${event.id}`, 55)
    expect((await container.resolve('eventRepository').findById(event.id))?.status).toBe(
      'announced'
    )
    expect(api.editMessageText.mock.calls[0]?.slice(0, 3)).toEqual([
      owner.chatId,
      55,
      expect.stringContaining('Event announced'),
    ])
    expect(api.editMessageText.mock.calls[0]?.[3]?.reply_markup).toBeUndefined()
    expect(api.answerCallbackQuery).toHaveBeenCalledTimes(1)
    await click(`event:announce:${event.id}`, 55)
    const messages = api.sendMessage.mock.calls.filter(([, text]) => text.includes('Squash:'))
    expect(messages).toHaveLength(flag ? 1 : 2)
    for (const [, text] of messages) expect(text).toContain('Playing — 1:\n@player')
    expect(await roster()).toMatchObject([{ status: 'in', participations: 1 }])
  })

  it('does not add the creator back on publish after opting out', async () => {
    await command('/event create tomorrow 19:00 1 private')
    const [event] = await container.resolve('eventRepository').getEvents()
    const repo = container.resolve('participantRepository')
    const [seat] = await repo.getEventParticipants(event.id)
    expect(seat).toBeDefined()
    await repo.markAsOut(event.id, seat.participantId)
    await click(`event:announce:${event.id}`, 56)
    expect((await container.resolve('eventRepository').findById(event.id))?.status).toBe(
      'announced'
    )
    expect(await repo.getEventParticipants(event.id)).toMatchObject([
      { status: 'out', participations: 0 },
    ])
  })

  it('rejects a button for someone else’s draft or a cancelled game', async () => {
    const other = await create('222222')
    const mine = await create()
    const repo = container.resolve('eventRepository')
    await repo.updateEvent(mine.id, { status: 'cancelled' })
    await click(`event:announce:${other.id}`, 55)
    await click(`event:announce:${mine.id}`, 56)
    expect((await repo.findById(other.id))?.status).toBe('created')
    expect((await repo.findById(mine.id))?.status).toBe('cancelled')
    expect(api.answerCallbackQuery.mock.calls[0]?.[1]?.text).toMatch(/owner/i)
    expect(api.answerCallbackQuery.mock.calls[1]?.[1]?.text).toMatch(/closed/i)
  })

  it('rolls back a draft when its initial signup fails', async () => {
    const repo = container.resolve('eventRepository')
    await expect(
      repo.createEvent({
        datetime: new Date(),
        ownerId: String(owner.userId),
        courts: 1,
        creatorParticipantId: 'pt_missing',
      })
    ).rejects.toThrow(/foreign key/i)
    expect(await repo.getEvents()).toHaveLength(0)
  })

  it('keeps the button usable if the private announcement could not be delivered', async () => {
    await command('/event create tomorrow 19:00 1 private')
    const repo = container.resolve('eventRepository')
    const [event] = await repo.getEvents()
    api.sendMessage.mockRejectedValueOnce(new Error('Telegram unavailable'))
    await click(`event:announce:${event.id}`, 55)
    expect((await repo.findById(event.id))?.status).toBe('created')
    expect(api.editMessageText).not.toHaveBeenCalled()
    await click(`event:announce:${event.id}`, 55)
    expect((await repo.findById(event.id))?.status).toBe('announced')
  })

  async function skipped() {
    const event = await create()
    const repo = container.resolve('participantRepository')
    const { participant } = await repo.findOrCreateParticipant(
      String(owner.userId),
      'player',
      'Player'
    )
    await repo.markAsOut(event.id, participant.id)
    await container.resolve('eventBusiness').announceEvent(event.id)
    const posted = await container.resolve('eventRepository').findById(event.id)
    api.sendMessage.mockClear()
    return { event, repo, participant, messageId: Number(posted!.telegramMessageId) }
  }

  it('offers a skipped owner again and restores one seat without another DM', async () => {
    const { event, repo, participant, messageId } = await skipped()
    await click(`edit:event:+participant:${event.id}`, messageId)
    expect(JSON.stringify(api.sendMessage.mock.calls)).toContain(`wizard:select:${participant.id}`)
    api.sendMessage.mockClear()
    await click(`wizard:select:${participant.id}`, messageId + 1)
    expect(await repo.findEventParticipant(event.id, participant.id)).toMatchObject({
      status: 'in',
      participations: 1,
    })
    expect(
      await container.resolve('eventAnnouncementRepository').getByEventId(event.id)
    ).toHaveLength(1)
    expect(api.sendMessage.mock.calls.filter(([chat]) => chat === owner.chatId)).toHaveLength(0)
  })

  it('resolves a typed handle and lets the owner finalize exactly once', async () => {
    const { event, repo, participant, messageId } = await skipped()
    await repo.findOrCreateParticipant('2345', 'other')
    await click(`edit:event:+participant:${event.id}`, messageId)
    await command('@PLAYER')
    expect(await repo.findEventParticipant(event.id, participant.id)).toMatchObject({
      status: 'in',
      participations: 1,
    })
    await command(`/event finalize ${event.id}`)
    await click('event:finalize', messageId)
    await command(`/event finalize ${event.id}`)
    expect((await container.resolve('eventRepository').findById(event.id))?.status).toBe(
      'finalized'
    )
    expect(await container.resolve('paymentRepository').getPaymentsByEvent(event.id)).toHaveLength(
      1
    )
  })

  it('rejects unknown input visibly, keeps the picker and accepts a retry', async () => {
    const { event, repo, messageId } = await skipped()
    const { participant } = await repo.findOrCreateParticipant('1234', 'second')
    await click(`edit:event:+participant:${event.id}`, messageId)
    await command('@missing')
    expect(api.sendMessage.mock.calls.at(-1)?.[1]).toContain('Choose a listed participant')
    expect(JSON.stringify(api.sendMessage.mock.calls.at(-1))).toContain(
      `wizard:select:${participant.id}`
    )
    await command('@second')
    expect(await repo.findEventParticipant(event.id, participant.id)).toMatchObject({
      status: 'in',
    })
    await click(`edit:event:-participant:${event.id}`, messageId)
    await command('@second')
    expect(await repo.findEventParticipant(event.id, participant.id)).toMatchObject({
      status: 'out',
    })
  })

  it.each(['code', 'plain'] as const)(
    'handles a pasted %s announcement in a DM',
    async (format) => {
      const event = await create()
      await command(`/event announce ${event.id}`, format)
      expect((await container.resolve('eventRepository').findById(event.id))?.status).toBe(
        'announced'
      )
    }
  )

  it.each(['/announce', '/event announce'])('lists only owned drafts for %s', async (text) => {
    const { event } = await skipped()
    const mine = await create()
    const other = await create('222222')
    await command(text)
    const sent = JSON.stringify(api.sendMessage.mock.calls)
    expect(sent).toContain(`wizard:select:${mine.id}`)
    expect(sent).not.toContain(event.id)
    expect(sent).not.toContain(other.id)
    await click(`wizard:select:${mine.id}`, 999)
    expect((await container.resolve('eventRepository').findById(mine.id))?.status).toBe('announced')
  })

  it('does not publish another owner’s private draft or reopen a closed event', async () => {
    const other = await create('222222')
    const mine = await create()
    const repo = container.resolve('eventRepository')
    await repo.updateEvent(mine.id, { status: 'cancelled' })
    await command(`/event announce ${other.id}`)
    await command(`/event announce ${mine.id}`)
    expect((await repo.findById(other.id))?.status).toBe('created')
    expect((await repo.findById(mine.id))?.status).toBe('cancelled')
  })

  it('ignores stale controls after a private game was settled', async () => {
    const { event, messageId, repo, participant } = await skipped()
    await repo.addToEvent(event.id, participant.id)
    const events = container.resolve('eventRepository')
    await events.updateEvent(event.id, { status: 'finalized' })
    for (const action of ['join', 'leave', 'add-court', 'delete-court', 'cancel']) {
      await click('event:' + action, messageId)
      expect(await events.findById(event.id)).toMatchObject({ status: 'finalized', courts: 1 })
      expect(await repo.findEventParticipant(event.id, participant.id)).toMatchObject({
        status: 'in',
        participations: 1,
      })
    }
    await command(`/event join ${event.id}`)
    await command(`/event cancel ${event.id}`)
    expect((await events.findById(event.id))?.status).toBe('finalized')
    expect((await repo.findEventParticipant(event.id, participant.id))?.participations).toBe(1)
  })

  it('shows actionable private reminders and never bills an empty game', async () => {
    const { event } = await skipped()
    await command('/start')
    const text = api.sendMessage.mock.calls.map(([, s]) => s).join(' ')
    expect(text).toContain(`/event join ${event.id}`)
    expect(text).toContain(`/event cancel ${event.id}`)
    expect(text).not.toContain('t.me/c/')
    await command(`/event finalize ${event.id}`)
    expect(api.sendMessage.mock.calls.at(-1)?.[1]).toContain(`/event join ${event.id}`)
    expect(await container.resolve('paymentRepository').getPaymentsByEvent(event.id)).toHaveLength(
      0
    )
  })
})
