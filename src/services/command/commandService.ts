import type { Context } from 'grammy'
import type { AppContainer } from '~/container'
import type { RegisteredCommand, SourceContext } from './types'
import type { CommandRegistry } from './commandRegistry'
import type { WizardService } from '~/services/wizard/wizardService'
import type { HydratedStep, WizardStep } from '~/services/wizard/types'
import { WizardCancelledError } from '~/services/wizard/types'

export interface RunInput {
  registered: RegisteredCommand
  args: string[]
  argsString?: string
  ctx: Context
  sudo?: boolean
}

export class CommandService {
  constructor(
    private container: AppContainer,
    private wizardService: WizardService
  ) {}

  async run({ registered, args, argsString, ctx, sudo }: RunInput): Promise<void> {
    try {
      // 1. Parse
      const input = {
        args,
        argsString: argsString ?? args.join(' '),
        ctx,
        container: this.container,
      }
      const result = await registered.parser(input)

      // 2. Check for parse error
      if (result.error) {
        await ctx.reply(result.error)
        return
      }

      // 3. Collect missing params via wizard
      for (const param of result.missing) {
        const step = registered.steps.find((s) => s.param === param)
        if (!step) {
          throw new Error(`No wizard step defined for param "${String(param)}"`)
        }

        const hydrated = this.hydrateStep(step, ctx.from?.id)
        ;(result.parsed as Record<string, unknown>)[param as string] =
          await this.wizardService.collect(hydrated, ctx)
      }

      // 4. Handle redirect (menu commands)
      if (registered.redirect) {
        const targetKey = registered.redirect(result.parsed)
        const registry: CommandRegistry = this.container.resolve('commandRegistry')
        const target = registry.get(targetKey)
        if (target) {
          await this.run({ registered: target, args: [], ctx })
        }
        return
      }

      // 5. Build source context
      const chatType = ctx.chat?.type === 'private' ? ('private' as const) : ('group' as const)
      const chatTitle = ctx.chat && 'title' in ctx.chat ? ctx.chat.title : undefined
      const chat = { id: ctx.chat?.id ?? 0, type: chatType, title: chatTitle }
      const user = {
        id: ctx.from?.id ?? 0,
        username: ctx.from?.username,
        firstName: ctx.from?.first_name,
        lastName: ctx.from?.last_name,
      }
      const source: SourceContext = ctx.callbackQuery
        ? { type: 'callback', callbackId: ctx.callbackQuery.id, chat, user, sudo }
        : { type: 'command', chat, user, sudo }

      // 6. Call handler
      await registered.handler(result.parsed, source)
    } catch (error) {
      if (error instanceof WizardCancelledError) {
        return
      }
      throw error
    }
  }

  private hydrateStep(step: WizardStep<unknown>, userId?: number): HydratedStep<unknown> {
    const { createLoader, ...rest } = step
    return {
      ...rest,
      load: createLoader?.(this.container, userId),
    }
  }
}
