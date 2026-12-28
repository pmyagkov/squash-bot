import type { WizardStep } from '~/services/wizard/types'
import { ParseError } from '~/services/wizard/types'
import { formatParticipantLabel } from '~/services/formatters/participant'
import { parseDate } from '~/utils/dateParser'
import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc'
import timezone from 'dayjs/plugin/timezone'

export { participantSelectStep as usernameStep } from '~/commands/shared/participantSelectStep'

dayjs.extend(utc)
dayjs.extend(timezone)

export const eventDateStep: WizardStep<string> = {
  param: 'day',
  type: 'select',
  prompt: 'Choose a date (or type any date, e.g. 2026-03-15):',
  columns: 4,
  createLoader: (container) => async () => {
    const tz = container.resolve('config').timezone
    const now = dayjs.tz(new Date(), tz)
    const days = []
    for (let i = 1; i <= 7; i++) {
      const date = now.add(i, 'day')
      days.push({
        value: date.format('YYYY-MM-DD'),
        label: date.format('ddd D'),
      })
    }
    return days
  },
  parse: (input: string): string => {
    const normalized = input.trim()
    if (!normalized) {
      throw new ParseError('Day cannot be empty')
    }
    try {
      parseDate(normalized)
    } catch {
      throw new ParseError(
        'Invalid date format. Use: YYYY-MM-DD, day name (sat, tue), today, tomorrow, or next (day)'
      )
    }
    return normalized
  },
}

export const eventTimeStep: WizardStep<string> = {
  param: 'time',
  type: 'text',
  prompt: 'Enter time (HH:MM):',
  parse: (input: string): string => {
    if (!/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/.test(input.trim())) {
      throw new ParseError('Invalid time format. Use HH:MM (e.g., 19:00)')
    }
    return input.trim()
  },
}

export const eventCourtsStep: WizardStep<number> = {
  param: 'courts',
  type: 'select',
  prompt: 'Choose number of courts (or type your own):',
  columns: 3,
  createLoader: () => async () => [
    { value: '2', label: '2' },
    { value: '3', label: '3' },
    { value: '4', label: '4' },
  ],
  parse: (input: string): number => {
    const n = parseInt(input, 10)
    if (isNaN(n) || n < 1) {
      throw new ParseError('Number of courts must be a positive number')
    }
    return n
  },
}

export const eventPrivacyStep: WizardStep<boolean> = {
  param: 'isPrivate',
  type: 'select',
  prompt: 'Public or private?',
  columns: 2,
  createLoader: () => async () => [
    { value: 'public', label: '📢 Public' },
    { value: 'private', label: '🔒 Private' },
  ],
  parse: (input: string): boolean => {
    const normalized = input.trim().toLowerCase()
    if (normalized === 'private') {
      return true
    }
    if (normalized === 'public') {
      return false
    }
    throw new ParseError('Choose public or private')
  },
}

export const draftSelectStep: WizardStep<string> = {
  param: 'eventId',
  type: 'select',
  prompt: 'Choose an event to announce:',
  emptyMessage: 'No events waiting for announcement.',
  createLoader: (container, userId) => async () => {
    const tz = container.resolve('config').timezone
    const events = await container.resolve('eventRepository').getEvents()
    const admin = await container.resolve('settingsRepository').getAdminId()
    return events
      .filter(
        (e) =>
          e.status === 'created' &&
          userId &&
          (e.ownerId === String(userId) || admin === String(userId))
      )
      .map((e) => ({
        value: e.id,
        label: dayjs(e.datetime).tz(tz).format('ddd, D MMM, HH:mm') + ' · ' + e.id,
      }))
  },
}

export const eventSelectStep: WizardStep<string> = {
  param: 'eventId',
  type: 'select',
  prompt: 'Choose an event:',
  emptyMessage: 'No announced events found.',
  createLoader: (container) => async () => {
    const tz = container.resolve('config').timezone
    const repo = container.resolve('eventRepository')
    const participantRepo = container.resolve('participantRepository')
    const events = await repo.getEvents()
    const announced = events.filter((e) => e.status === 'announced')
    return Promise.all(
      announced.map(async (e) => {
        const date = dayjs(e.datetime).tz(tz).format('ddd, D MMM, HH:mm')
        let label = date
        if (e.ownerId) {
          const owner = await participantRepo.findByTelegramId(e.ownerId)
          if (owner) {
            label = `${formatParticipantLabel(owner)} — ${date}`
          }
        }
        return { value: e.id, label }
      })
    )
  },
}

export const scaffoldSelectStep: WizardStep<string> = {
  param: 'scaffoldId',
  type: 'select',
  prompt: 'Choose a scaffold:',
  emptyMessage: 'No active scaffolds found.',
  createLoader: (container) => async () => {
    const repo = container.resolve('scaffoldRepository')
    const participantRepo = container.resolve('participantRepository')
    const scaffolds = await repo.getScaffolds()
    const active = scaffolds.filter((s) => s.isActive)
    return Promise.all(
      active.map(async (s) => {
        const date = `${s.dayOfWeek} ${s.time}`
        let label = date
        if (s.ownerId) {
          const owner = await participantRepo.findByTelegramId(s.ownerId)
          if (owner) {
            label = `${formatParticipantLabel(owner)} — ${date}`
          }
        }
        return { value: s.id, label }
      })
    )
  },
}
