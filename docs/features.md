# Features

Detailed feature descriptions for integration and E2E test naming.

---

## Scaffold Management

### scaffold-create ✅

Create scaffold template for recurring sessions.

**Actor:** Admin
**Chat:** Test or Main

**Flow:**
1. Admin sends `/scaffold create Tue 21:00 2`
2. Bot validates: day, time format, courts number
3. Bot creates scaffold in Notion (status: active)
4. Bot replies: `✅ Created scaffold sc_xxx: Tue 21:00, 2 court(s), announcement default`

**Errors:**
- Not admin → `❌ This command is only available to administrators`
- Missing parameters → `Usage: /scaffold create <day> <time> <courts>\n\nExample: /scaffold create Tue 21:00 2\n\nDays of week: Mon, Tue, Wed, Thu, Fri, Sat, Sun`
- Invalid day → `Invalid day of week: <day>\n\nValid values: Mon, Tue, Wed, Thu, Fri, Sat, Sun`
- Invalid courts (< 1) → `Number of courts must be a positive number`

---

### scaffold-list ✅

List all scaffolds.

**Actor:** Admin
**Chat:** Test or Main

**Flow:**
1. Admin sends `/scaffold list`
2. Bot fetches all scaffolds from Notion
3. Bot replies with list:
```
📋 Scaffold list:

sc_1: Tue 21:00, 2 court(s), ✅ active
sc_2: Sat 19:00, 3 court(s), ❌ inactive
```

**Empty state:** `📋 No scaffolds found`

---

### scaffold-edit ✅

Interactive edit menu for scaffolds. Replaces the old toggle command.

**Actor:** Any user
**Chat:** Test or Main

**Flow:**
1. User sends `/scaffold update sc_1` (or `/scaffold update` for wizard picker)
2. Bot shows edit menu with current scaffold details and inline keyboard
3. User clicks action buttons to modify scaffold fields
4. Bot re-renders edit menu after each change

**Edit menu message:**
```
✏️ Scaffold sc_1

📅 Tue at 21:00
🏟 Courts: 2
🟢 Active
```

**Inline buttons:**
```
[Change day] [Change time]
[+court] [-court]
[Toggle active]
[Done]
```

**Actions:**
- `Change day` → wizard collects new day via inline select
- `Change time` → wizard collects new time via text input
- `+court` → increment courts
- `-court` → decrement courts (min 1)
- `Toggle active` → flip isActive status
- `Done` → remove keyboard (finalize editing)

**Errors:**
- Missing ID (no scaffolds to pick) → wizard prompt
- Not found → `❌ Scaffold sc_1 not found`

---

### scaffold-edit-announcement ✅

Edit announcement deadline per scaffold via wizard (new message, not edit).

**Actor:** Any user
**Chat:** Test or Main

**Flow:**
1. User opens scaffold edit menu (`/scaffold update sc_1`)
2. User clicks [📣 Announcement] button
3. Bot sends NEW message with day selection (1–3 days before scaffold day), showing scaffold day and time for context
4. User picks a day button (e.g., Fri for a Sat scaffold)
5. Bot sends NEW message with time selection: [10:00] [18:00] — user can also type custom HH:MM
6. User picks preset time or types custom HH:MM
7. Bot saves announcement deadline and re-renders edit menu

**Display format:** `📣 Announcement: a day before, 10:00` or `📣 Announcement: 2 days before, 18:00`

**Wizard steps:**
- Step 1 (select): day offset — buttons for 1–3 days before scaffold day
- Step 2 (select + text): time — preset buttons (10:00, 18:00) or free text HH:MM

**Default:** Falls back to global `announcement_deadline` setting from database when scaffold has no override.

---

### scaffold-delete ✅

Soft-delete scaffold (can be restored with undo-delete).

**Actor:** Owner or Admin
**Chat:** Test or Main

**Flow:**
1. User sends `/scaffold delete sc_1`
2. Bot checks ownership (owner or global admin)
3. Bot soft-deletes scaffold (sets `deletedAt` timestamp)
4. Bot replies: `✅ Scaffold sc_1 removed`

**Undo-delete:**
1. User sends `/scaffold undo-delete sc_1`
2. Bot checks scaffold exists and is deleted
3. Bot checks ownership
4. Bot restores scaffold (clears `deletedAt`)
5. Bot replies: `✅ Scaffold sc_1 restored`

**Errors:**
- Missing ID → `Usage: /scaffold undo-delete <scaffoldId>`
- Not found → `❌ Scaffold sc_1 not found`
- Not deleted → `❌ Scaffold sc_1 is not deleted`
- Not owner/admin → `❌ Only the owner or admin can restore this scaffold`

---

### scaffold-ownership ✅

Scaffold owner assignment and ownership transfer.

#### Owner assignment

Creator of the scaffold becomes its owner. Any user can create scaffolds.

#### Ownership transfer

Owner or global admin can transfer scaffold to another user via `/scaffold transfer <id> <userId>`.

---

### event-private ✅

Private scaffolds and events — announcements go to owner's DM, owner manages participants manually.

**Scaffold privacy:**
- Create private scaffold: `/scaffold create Tue 21:00 2 private`
- Toggle privacy via edit menu: `🔒 Private` / `🔓 Public` button
- Private scaffolds have a default participant list managed via Participants submenu
- `🔒` indicator shown in scaffold list

**Private event behavior:**
- Events inherit `isPrivate` from scaffold (or set via `private` arg on manual create)
- Announcement sent to **owner's DM** instead of group chat (no pin)
- The owner can join or leave and use the participant picker to manage other players.
- The picker accepts a listed player by button, ID or case-insensitive @username. Skipped players can rejoin. Invalid input keeps the choices visible.
- Adding a player reuses an existing private announcement when available.
- Scaffold participants are auto-copied to event on creation
- Any action (join, leave, skip, add/remove participant, court change) updates **all** participant DMs and the owner's DM
- Privacy toggle in edit menu (cannot make public once announced privately)
- `🔒` indicator shown in event list

**3-tier fallback for payment notifications:**
1. Owner DM (private events)
2. Main chat
3. Original chat (fallback)

**Constraints:**
- Cannot switch announced private event to public
- Pin/unpin skipped for private events (cancel/restore)

---

## Event Management

### event-create ✅

Create events manually or automatically from scaffolds.

#### Manual create

Create one-time event outside regular schedule.

**Actor:** Any user
**Chat:** Test or Main

**Flow:**
1. User sends `/event create 2024-01-20 19:00 2`
2. Bot parses date (absolute or relative: today, tomorrow, sat, next tue)
3. The bot saves the draft and signs up its creator for one place in the same transaction, for both private and public games.
4. The confirmation includes a **📢 Announce** button. The creator can leave before publishing.

**Date formats:**
- Absolute: 2024-01-20
- Relative: today, tomorrow, sat, tue, next tue, next saturday

**Errors:**
- Missing parameters → `Usage: /event create <date> <time> <courts>\n\nExamples:\n/event create 2024-01-20 19:00 2\n/event create tomorrow 19:00 2\n/event create sat 19:00 2\n/event create next tue 21:00 2`
- Invalid date → `❌ Invalid date format: <date>`
- Invalid time → `❌ Invalid time format. Use HH:MM (e.g., 19:00)`
- Invalid courts → `❌ Number of courts must be a positive number`

#### Wizard

When `/event create` is called without arguments, bot guides user through interactive wizard: day → time → courts.

#### Spawn from scaffold

Create event manually from scaffold template.

**Actor:** Any user
**Chat:** Test or Main

**Flow:**
1. User sends `/event create-by-scaffold sc_1`
2. Bot finds scaffold by ID
3. Bot calculates next occurrence date/time
4. Bot checks if event already exists for this scaffold + datetime
5. The bot creates a draft with the scaffold's privacy and owner, and signs up the person who ran `/event spawn`. Scheduled events keep their configured roster.
6. The confirmation includes **📢 Announce** if the requester is the owner or an admin.

**Errors:**
- Missing scaffold ID → `Usage: /event create-by-scaffold <scaffold-id>\n\nExample: /event create-by-scaffold sc_a1b2`
- Scaffold not found → `❌ Scaffold sc_xxx not found`
- Event already exists → `❌ Event already exists for scaffold sc_xxx at this time`

#### Auto-create from scaffold (API)

Auto-create event from scaffold on schedule.

**Actor:** System (n8n)
**Trigger:** POST /check-events (every 15 min)

**Flow:**
1. n8n calls POST /check-events
2. Bot fetches all active scaffolds
3. For each scaffold, checks if event exists for next occurrence
4. If no event and time to create (based on `announcement_deadline` setting):
   - Creates event in Notion (status: created)
   - Immediately announces event (see event-announce)
5. Bot responds 200 OK to n8n

**Duplicate check:** scaffold_id + datetime pair (within 1 hour)

**Edge case:** Uses `shouldTrigger` with time offset notation to determine creation time

#### Auto-announce created events (API) ✅

Handled as part of the `/check-events` endpoint. See [architecture.md — Scenario 2](architecture.md#scenario-2-generate-event-from-scaffold) for implementation details.

---

### event-announce ✅

Announce event in chat.

The owner or admin can send `/event announce <id>` or `/announce <id>` in a DM, including pasted code. Without an ID, the picker lists drafts they can announce, including past games. Closed games stay closed. Private games follow the private announcement flow above.

**Flow:**
1. The owner or admin taps **📢 Announce** or sends `/event announce ev_15`. Publication shows the existing roster and preserves any opt-outs. The scheduler can also publish a draft.
2. Bot unpins all previously pinned announcements (group + owner DM)
3. Bot sends announcement to group with join/leave buttons
4. Bot pins group message
5. Bot sends mirrored announcement to owner DM with management buttons
6. Bot pins owner DM message
7. Bot saves announcement records (group + owner DM)
8. Bot updates event status → announced
9. For a button press, the bot updates the confirmation to **📢 Event announced** and removes the button. If delivery fails, the draft remains available for retry.

**Message format:**
```
🎾 Squash: Tuesday, 21 January, 21:00
Courts: 2

Participants:
(nobody yet)
```

**Inline buttons (group message — announced status):**
```
[I'm in] [I'm out]
```

**Inline buttons (owner DM — announced status):**
```
[I'm in] [I'm out]
[+court] [-court]
[✅ Finalize] [❌ Cancel]
```

**Owner DM:** When a public event is announced, the bot sends a mirrored announcement to the owner's DM with management buttons. Both group and DM messages are pinned and kept in sync.

**Errors:**
- Missing ID → `Usage: /event announce <id>\n\nExample: /event announce ev_a1b2`
- Not found → `❌ Event ev_15 not found`
- Already announced → `ℹ️ Event ev_15 is already announced`

---

### event-list ✅

List events.

**Actor:** Any user
**Chat:** Test or Main

**Flow:**
1. User sends `/event list`
2. Bot fetches events from Notion
3. Bot replies with list:
```
📋 Event list:

ev_15: Sat 20 Jan 19:00, 2 courts, announced
ev_16: Tue 23 Jan 21:00, 3 courts, created
```

**Empty state:** `📋 No events found`

---

### event-ownership ✅

Event owner assignment and ownership transfer.

#### Owner assignment

Ad-hoc events: creator becomes owner. Scaffold events: inherit scaffold owner.

#### Ownership transfer

Owner or global admin can transfer event to another user via `/event transfer <id> <userId>`.

---

### event-edit ✅

Interactive edit menu for events.

**Actor:** Any user
**Chat:** Test or Main

**Flow:**
1. User sends `/event update ev_1` (or `/event update` for wizard picker)
2. Bot shows edit menu with current event details and inline keyboard
3. User clicks action buttons to modify event fields
4. Bot re-renders edit menu after each change

**Edit menu message:**
```
✏️ Event ev_1

📅 Tue 01 Mar at 19:00
🏟 Courts: 2
📝 Created
```

**Inline buttons:**
```
[Change date] [Change time]
[+court] [-court]
[Done]
```

**Actions:**
- `Change date` → wizard collects new date via select/text input
- `Change time` → wizard collects new time via text input
- `+court` → increment courts
- `-court` → decrement courts (min 1)
- `Done` → remove keyboard (finalize editing)

**Constraints:**
- Edit actions (except Done) are silently ignored for events in cancelled, finalized, or paid status

**Errors:**
- Not found → `❌ Event ev_1 not found`

---

### event-delete ✅

Soft-delete event (can be restored with undo-delete).

**Actor:** Owner or Admin
**Chat:** Test or Main

**Flow:**
1. User sends `/event delete ev_1`
2. Bot checks ownership (owner or global admin)
3. Bot soft-deletes event (sets `deletedAt` timestamp)
4. Bot replies: `✅ Event ev_1 deleted`

**Undo-delete:**
1. User sends `/event undo-delete ev_1`
2. Bot checks event exists and is deleted
3. Bot checks ownership
4. Bot restores event (clears `deletedAt`)
5. Bot replies: `✅ Event ev_1 restored`

**Note:** Event delete (soft) is separate from event cancel (status change). Delete hides the event entirely; cancel changes status to 'cancelled' but event remains visible.

**Errors:**
- Missing ID → `Usage: /event undo-delete <eventId>`
- Not found → `❌ Event ev_1 not found`
- Not deleted → `❌ Event ev_1 is not deleted`
- Not owner/admin → `❌ Only the owner or admin can delete/restore this event`

---

### event-cancel ✅

Cancel event.

#### Cancel (command)

**Actor:** Any user
**Chat:** Test or Main

**Flow:**
1. User sends `/event cancel ev_15`
2. Bot updates event status → cancelled
3. If event was announced:
   - Bot sends cancellation message to Main chat
4. Bot replies: `✅ Event ev_15 cancelled`

**Cancellation message:** `❌ Event ev_15 has been cancelled.`

**Errors:**
- Missing ID → `Usage: /event cancel <id>\n\nExample: /event cancel ev_a1b2`
- Not found → `❌ Error: Event ev_15 not found`

#### Cancel (callback)

Cancel event via inline button.

**Actor:** Any user
**Chat:** Main (under announcement message)

**Flow:**
1. User clicks [❌ Cancel] button
2. Bot updates event status → cancelled
3. Bot updates announcement message (adds "❌ Event cancelled")
4. Bot shows [🔄 Restore] button
5. Bot unpins message
6. Bot logs action

#### Restore

Restore cancelled event.

**Actor:** Any user
**Chat:** Main (under cancelled announcement message)

**Flow:**
1. User clicks [🔄 Restore] button
2. Bot updates event status → announced
3. Bot restores full announcement with action buttons
4. Bot pins message
5. Bot logs action

---

## Event Participants

### event-participants ✅

Register for or unregister from event.

#### Join

**Actor:** Any user
**Chat:** Main (under announcement message)

**Flow:**
1. User clicks [I'm in] button under event announcement
2. Bot identifies user (by telegram_id → username or "First Last")
3. Bot finds or creates Participant record
4. Bot creates/updates EventParticipant (participations +1)
5. Bot updates announcement message with new participant list
6. Bot logs action to Technical chat

**Message update:**
```
Participants (3):
@pasha (×2), @vasya
```

**Note:** Each click adds +1 participation (same user can click multiple times)

#### Leave

**Actor:** Any user
**Chat:** Main (under announcement message)

**Flow:**
1. User clicks [I'm out] button under event announcement
2. Bot finds user's EventParticipant record
3. Bot decrements participations (-1)
4. If participations = 0 → removes EventParticipant record
5. Bot updates announcement message
6. Bot logs action to Technical chat

**Edge case:** If user not registered → returns error "You are not registered"

---

### event-skipping

Show who declined ("I'm out") in a separate "😢 Skipping" section in announcements. Anyone can decline, even without being registered first.

**Actor:** Any user
**Chat:** Main (under announcement message) or Private (private event DM)

#### Skip (not registered)

**Flow:**
1. User who is NOT in participants clicks [😢 I'm out]
2. Bot creates EventParticipant with `status = 'out'`, `participations = 0`
3. Bot updates announcement — user appears in "😢 Skipping" section
4. Bot answers callback: "Noted, you're skipping 😢"
5. Bot logs `participant_left` to Technical chat

**Message update:**
```
✋ Playing — 2:
@pasha, @vasya

😢 Skipping — 1:
<code>@kolya</code>
```

#### Skip (was registered)

**Flow:**
1. User who IS in participants clicks [😢 I'm out]
2. Bot changes EventParticipant: `status = 'out'`, `participations = 0`
3. Bot updates announcement — user moves from Playing to Skipping
4. Bot answers callback: "You're out 😢"

#### Rejoin after skip

**Flow:**
1. User in Skipping section clicks [✋ I'm in]
2. Bot changes EventParticipant: `status = 'in'`, `participations = 1`
3. Bot updates announcement — user moves from Skipping to Playing
4. Bot answers callback: "Welcome back! ✋"

#### Already skipping

**Flow:**
1. User already in Skipping clicks [😢 I'm out] again
2. No change
3. Bot answers callback: "You're already skipping"

**Announcement format rules:**
- "✋ Playing" shown only if at least one `status = 'in'`
- "😢 Skipping" shown only if at least one `status = 'out'`
- If both empty — nothing shown
- Skipping names in `<code>` tags (no Telegram mention/ping)

**Finalization:** only `status = 'in'` participants → payments. Skipping participants ignored.
After finalize, the "😢 Skipping" section remains visible in the announcement (for history), but join/leave buttons are removed.

---

### event-always-in-out

Subscribe to a scaffold as "always in" or "always out". Future events from this scaffold auto-register or auto-decline.

**Actor:** Any user
**Chat:** Main (under announcement message) or Private (private event DM)

**Depends on:** event-skipping

#### Subscribe always in

**Flow:**
1. User clicks [🦾 I'm always in] under event announcement
2. Bot adds user to scaffold_participants with `role = 'always_in'`
3. Bot also registers user on current event (`status = 'in'`, if not already)
4. Bot answers callback: "You're now always in for Tuesday squash 🦾"

**Next event:**
1. Event auto-created from scaffold
2. User auto-added to event_participants with `status = 'in'`, `participations = 1`
3. For private events: personal DM sent automatically

#### Subscribe always out

**Flow:**
1. User clicks [😭 I'm always out] under event announcement
2. Bot adds user to scaffold_participants with `role = 'always_out'`
3. Bot also marks user on current event (`status = 'out'`)
4. Bot answers callback: "You're now always out for Tuesday squash 😭"

**Next event:**
1. Event auto-created from scaffold
2. User auto-added to event_participants with `status = 'out'`, `participations = 0`
3. For private events: no DM sent

#### Switch subscription

**Flow:**
1. User with `always_out` clicks [🦾 I'm always in]
2. Bot updates scaffold_participants `role` to `'always_in'`
3. Bot registers user on current event
4. Bot answers callback: "Switched to always in for Tuesday squash 🦾"

#### Override on event level

**Flow:**
1. User with `always_out` clicks [✋ I'm in] on a specific event
2. Bot changes event_participants `status = 'in'` for this event only
3. Scaffold-level `role` is NOT changed
4. Bot answers callback: "You're in! ✋" (same as regular join)

#### Ad-hoc event (no scaffold)

**Flow:**
1. User clicks [🦾 I'm always in] on an ad-hoc event (no scaffold)
2. Bot answers callback: "This event has no recurring schedule"
3. No action taken

**Idempotent:** pressing same button again → no-op with "You're already always in/out" response.

---

## Session Management

### event-courts ✅

Change court count for event.

**Actor:** Any user
**Chat:** Main (under announcement message)

**Flow (add court):**
1. User clicks [+court] button
2. Bot increments courts count (+1)
3. Bot updates announcement message
4. Bot logs action

**Flow (remove court):**
1. User clicks [-court] button
2. Bot checks if courts > 1
3. Bot decrements courts count (-1)
4. Bot updates announcement message
5. Bot logs action

**Buttons visible:** After event announced, until finalized

**Errors:**
- Cannot remove last court → callback answer: "Cannot remove last court"

---

### event-finalize ✅

The owner or admin can finalize an announced session with at least one active player. The bot creates payment records and sends personal notifications. Replaying a stale finalize button or command after closure leaves the bills unchanged.

**Related:** `event-payment-notifications`, `fallback-notification`

**Flow:**
1. User clicks [✅ Finalize] button
2. Button immediately changes to [⏳ In progress] (UI protection)
3. Bot acquires event lock (concurrency protection)
4. Bot checks if there are participants
5. Bot creates Payment record for each participant:
   - `amount = court_price × courts × participations / total_participations`
   - `is_paid = false`, `paid_at = null`, `reminder_count = 0`
6. Bot updates event status → finalized
7. Bot sends personal payment notification to each participant (see event-payment-notifications)
   - Collects list of failed deliveries
8. If any deliveries failed → send fallback message (see fallback-notification)
9. Bot updates announcement message:
   - Removes buttons: [I'm in], [I'm out], [+court], [-court], [❌ Cancel]
   - Changes button: [✅ Finalize] → [↩️ Unfinalize]
   - Adds status: "✅ Finalized"
10. Bot releases event lock

**Announcement after finalize:**
```
🎾 Squash: Tuesday, 21 January, 21:00
Courts: 2

✋ Playing — 4:
@pasha (×2), @vasya, @petya

😢 Skipping — 1:
<code>@kolya</code>

✅ Finalized

[↩️ Unfinalize]
```

**Errors:**
- No participants → callback answer: "No participants to finalize"
- Event already locked → callback answer: "⏳ Operation already in progress"

#### Unfinalize

Unfinalize session and clean up payment records.

**Actor:** Any user
**Chat:** Main (under announcement message)

**Flow:**
1. User clicks [↩️ Unfinalize] button
2. Button immediately changes to [⏳ In progress...] (UI protection)
3. Bot acquires event lock
4. Bot deletes all Payment records for this event
5. Bot tries to delete personal payment messages (best effort, ignores errors)
6. Bot updates event status → announced
7. Bot restores announcement message:
   - Removes "✅ Finalized" status
   - Removes payment checkmarks from participants
   - Restores full button set: [I'm in], [I'm out], [+court], [-court], [✅ Finalize], [❌ Cancel]
8. Bot releases event lock

**Result:** Event returns to pre-finalized state

**Errors:**
- Event already locked → callback answer: "⏳ Operation already in progress"

---

## Payments

### event-payment ✅

Mark payment as paid or cancel payment mark via personal message.

#### Mark paid

**Actor:** Any user (marks own payment)
**Chat:** Private (personal payment message)

**Flow:**
1. User clicks [✅ I paid] button in personal message
2. Bot acquires event lock
3. Bot finds user's Payment record by event_id + telegram_id
4. Bot sets is_paid = true, paid_at = now()
5. Bot updates personal message:
   - Adds line: "✓ Paid on 04.02 at 12:00"
   - Changes button: [✅ I paid] → [↩️ Undo] with callback payment:cancel:{event_id}
6. Bot updates announcement message in Main chat:
   - Adds checkmark to participant: "@pasha (×2) ✓"
7. Bot releases event lock

**Updated personal message:**
```
💰 Payment for Squash 21.01 21:00

Courts: 2 × 2000 din = 4000 din
Participants: 4
Full details: [link]

Your amount: 1000 din

✓ Paid on 04.02 at 12:00

[↩️ Undo]
```

**Updated announcement:**
```
Participants (4):
@pasha (×2) ✓, @vasya, @petya ✓
```

**Errors:**
- Event locked → callback answer: "⏳ In Progress"

#### Cancel payment

**Actor:** Any user (cancels own payment)
**Chat:** Private (personal payment message)

**Flow:**
1. User clicks [↩️ Undo] button in personal message
2. Bot acquires event lock
3. Bot finds user's Payment record
4. Bot sets is_paid = false, paid_at = null
5. Bot updates personal message:
   - Removes line: "✓ Paid on..."
   - Changes button: [↩️ Undo] → [✅ I paid]
6. Bot updates announcement message in Main chat:
   - Removes checkmark: "@pasha (×2) ✓" → "@pasha (×2)"
7. Bot releases event lock

**Errors:**
- Event locked → callback answer: "⏳ Operation already in progress"

---

### event-payment-notifications ✅

Send personal payment notification to each participant after finalization.

**Actor:** System (triggered by event-finalize)
**Chat:** Private DM to each participant

**Flow:**
1. For each participant in event:
   - Try to send personal DM with payment details
   - If success: save message_id to Payment.personal_message_id
   - If fail (can't initiate conversation): add to failedParticipants[]
2. Return list of failed participants

**Personal message format:**
```
💰 Payment for Squash 21.01 21:00

Courts: 2 × 2000 din = 4000 din
Participants: 4
Full details: [link to announcement]

Your amount: 1000 din

[✅ I paid]
```

**Link format:** `https://t.me/c/{chat_id}/{message_id}` (link to announcement)

**Button:** `[✅ I paid]` with callback `payment:mark:{event_id}`

**Typical failure:** "Forbidden: bot can't initiate conversation with a user"

---

### fallback-notification ✅

Notify users in group chat who couldn't receive personal messages (general purpose).

**Actor:** System (triggered by event-finalize if deliveries failed)
**Chat:** Main

**Condition:** `failedParticipants.length > 0`

**Flow:**
1. Send single message to Main chat
2. Mention all failed participants with @username (or display_name if no username)
3. Include deep link to bot chat

**Message format:**
```
⚠️ I can't reach you personally, guys

@pasha, @vasya, @petya

Please start a chat with me: [Bot Name]

(Click the link and send /start)
```

**Link:** `https://t.me/{bot_username}?start` (deep link to bot with /start)

**Related:** `start-onboarding` - users need to send /start to enable DMs

---

### payment-debt ✅

Check own unpaid debts with collector payment info.

**Actor:** Any user
**Chat:** Private

**Flow:**
1. User sends `/payment debt`
2. Bot looks up participant by telegram ID
3. Bot fetches all unpaid payments for this participant
4. Bot formats debt summary with event dates, amounts, and collector payment info
5. Bot sends formatted message

**Message (has debts):**
```
💰 Your unpaid debts:

���� Tue, 21 Jan, 21:00
   Amount: 1000 din
   💳 Card: 1234-5678-9012-3456

📅 Sat, 18 Jan, 19:00
   Amount: 1500 din

Total: 2500 din
```

**Message (no debts):** `✅ You have no unpaid debts`

**Errors:**
- Participant not found → `You are not registered yet. Send /start first.`

---

### admin-payment-debt ✅

View all outstanding debts (admin only).

**Actor:** Admin
**Chat:** Private

**Flow (all debts):**
1. Admin sends `/admin payment debt`
2. Bot fetches all unpaid payments
3. Bot groups by event, resolves participant names
4. Bot formats summary with per-event breakdown and totals

**Flow (per-user debts):**
1. Admin sends `/admin payment debt @username`
2. Bot finds participant by username
3. Bot fetches unpaid payments for that participant
4. Bot formats debt summary (same as `payment-debt` but for the target user)

**Message (all debts):**
```
💰 Outstanding debts:

📅 Tue, 21 Jan, 21:00
   @vasya — 1000 din
   @petya — 1500 din

📅 Sat, 18 Jan, 19:00
   @vasya — 2000 din

Total: 3 unpaid payments
```

**Message (no debts):** `✅ No outstanding debts`

**Errors:**
- User not found → `Participant @username not found`

**Next steps (what admin can do after viewing debts):**
- Mark partial repayment: `/admin repay @username <amount>` (see `admin-repay`)
- Send a direct reminder to a user: `/admin say @username <message>` (see `admin-say`)
- Users also receive automated payment notifications via the bot after finalization (see `event-payment-notifications`)

---

## User Profile

### info-payment ✅

Save or view personal payment info.

**Actor:** Any user
**Chat:** Private

**Flow (save):**
1. User sends `/info payment 1234-5678-9012-3456`
2. Bot saves text as participant's `paymentInfo`
3. Bot confirms: `✅ Payment info saved: 1234-5678-9012-3456`

**Flow (view):**
1. User sends `/info payment` (no args)
2. Bot shows current value: `💳 Your payment info: 1234-5678-9012-3456`
3. If not set: `ℹ️ No payment info set. Use: /info payment <text>`

**Menu:**
- `/info` shows menu wizard with `💳 Payment info` option

---

## Admin

### admin ✅

Admin command routing middleware.

**Actor:** Admin
**Chat:** Any

**Flow:**
1. User sends `/admin <command> <subcommand> [args...]`
2. Bot checks if user is the global admin
3. Bot routes to the corresponding command handler

**Errors:**
- Not admin → "This command is only available to administrators"
- No inner command → "Usage: /admin <command> <subcommand> [args...]"
- Unknown command → "Unknown admin command"

---

## Notifications

### notify-not-finalized

Remind to finalize completed event.

**Actor:** System (n8n)
**Trigger:** POST /check-events (every 15 min)
**Chat:** Main

**Flow:**
1. n8n calls POST /check-events
2. Bot finds events where: 2h passed since start AND status ≠ finalized
3. For each such event:
   <!-- - Bot updates status → finished (if not already) -->
   - Bot sends reminder to admin's chat with a link to an announcement message. `fallback-notification` if unsuccesfull.
4. Repeats every 2 hours until finalized

**Message:** "⚠️ Squash January 21 completed but not finalized. Press ✅ Finalize."

---

### notify-weekly-summary

Send weekly debt summary.

**Actor:** System (n8n)
**Trigger:** POST /check-payments on Thursday
**Chat:** Private → Main (fallback)

**Flow:**
1. n8n calls POST /check-payments on Thursday
2. Bot finds all participants with any unpaid debt
3. For each debtor:
   - Try send summary to private message
   - If failed → send to Main chat with @mention

**Message:**
```
📊 Weekly Summary

Your total debt: 3500 ₽

• 21.01 — 1000 ₽
• 18.01 — 1500 ₽
• 14.01 — 1000 ₽

You can mark payment in corresponding messages in chat.
```

---

### notify-capacity-overflow

Warn admin about too many participants.

**Actor:** System
**Trigger:** After event-participant-join, event-participant-leave, or event-adjust-courts
**Chat:** Private (admin) → Main (fallback)

**Condition:** total_participations > courts × max_players_per_court (default: 4)

**Flow:**
1. Capacity check triggered (after registration/court change)
2. If overcapacity AND overcapacity_notified = false:
   - Try send to admin's private message
   - If failed → send to Main chat with @admin mention
   - Set overcapacity_notified = true

**Message:**
```
⚠️ Event overflow: Tuesday, January 21, 21:00

Courts: 2 (capacity: 8 players)
Registered: 10 participations

Please book additional courts or manage registrations.
```

**Reset:** overcapacity_notified resets on any participant/court change

---

### notify-excess-courts

Warn admin about too few participants for booked courts.

**Actor:** System
**Trigger:** POST /check-events (checks day before event at 23:59)
**Chat:** Private (admin) → Main (fallback)

**Condition:** total_participations < courts × min_players_per_court (default: 2)

**Flow:**
1. Check runs day before event
2. If undercapacity AND overcapacity_notified = false:
   - Try send to admin's private message
   - If failed → send to Main chat with @admin mention
   - Set overcapacity_notified = true

**Message:**
```
⚠️ Low attendance: Tuesday, January 21, 21:00

Courts: 3 (minimum efficient: 6 players)
Registered: 3 participations

Consider releasing some courts.
```

---

### notify-no-participants

Warn admin when no one registered.

**Actor:** System
**Trigger:** POST /check-events (checks day before event at 23:59)
**Chat:** Private (admin) → Main (fallback)

**Condition:** total_participations = 0 AND event.min_participants > 0

**Flow:**
1. Check runs day before event
2. If no participants AND overcapacity_notified = false:
   - Try send to admin's private message
   - If failed → send to Main chat with @admin mention
   - Set overcapacity_notified = true

**Message:**
```
⚠️ No participants: Tuesday, January 21, 21:00

No one has registered for this session.
Consider cancelling: /event cancel ev_xxx
```

---

## History & Debts

### my-history

View own participation history.

**Actor:** Any user
**Chat:** Any

**Flow:**
1. User sends `/my history <filter>`
2. Bot identifies user
3. Bot fetches user's EventParticipant + Payment records
4. Bot formats and sends history

**Filter formats:**
- `/my history 10` — last 10 sessions
- `/my history 12.24` — December 2024
- `/my history 10.24-12.24` — October to December 2024

**Message:**
```
📋 Your history (last 5):

21.01 Tue — 1000 ₽ ✓
18.01 Sat — 1500 ₽ ✓
14.01 Tue — 1000 ₽ (not paid)
11.01 Sat — 2000 ₽ ✓
07.01 Tue — 1000 ₽ ✓
```

**Empty state:** "No participation history found"

---

### ~~my-debt~~ → superseded by `payment-debt`

Replaced by `/payment debt` (see Payments section).

---

### ~~admin-debts~~ → superseded by `admin-payment-debt`

Replaced by `/admin payment debt` (see Payments section).

---

### admin-history

View any user's history.

**Actor:** Admin
**Chat:** Any

**Flow:**
1. Admin sends `/admin history @username <filter>`
2. Bot finds participant by username
3. Bot fetches their EventParticipant + Payment records
4. Bot formats and sends history (same format as my-history)

**Errors:**
- Not admin → "Only admins can view other users' history"
- User not found → "Participant @username not found"

---

### admin-repay ❓❓❓

Mark debt as repaid (without linking to specific event).

**Actor:** Admin
**Chat:** Any

**Flow:**
1. Admin sends `/admin repay @vasya 1000`
2. Bot finds participant
3. Bot reduces total debt by amount (marks oldest unpaid first, or creates credit)
4. Bot replies with confirmation

**Message:** "@vasya's debt reduced by 1000 ₽. Remaining: 1500 ₽"

**Edge cases:**
- Amount > debt → "Amount exceeds debt. Current debt: 500 ₽"
- No debt → "@vasya has no outstanding debt"

**Errors:**
- Not admin → "Only admins can mark repayments"
- User not found → "Participant @vasya not found"
- Invalid amount → "Invalid amount. Use: /admin repay @username <number>"

---

## Settings

### settings-read ✅

Read settings from Notion.

**Actor:** System
**Trigger:** On demand (when settings needed)

**Flow:**
1. Service method called (e.g., getCourtPrice())
2. Bot fetches Settings table from Notion
3. Bot returns requested value

**Settings table (Notion):**

| key | value | description |
|-----|-------|-------------|
| court_price | 2000 | Price per court in local currency |
| timezone | Europe/Belgrade | Timezone for date/time calculations |
| announcement_deadline | -1d 12:00 | When to create/announce events (time offset notation) |
| cancellation_deadline | -1d 23:00 | Deadline for cancellation warnings |
| max_players_per_court | 4 | Maximum players per court for overflow detection |
| min_players_per_court | 2 | Minimum players per court for underflow detection |

**Default values:**
- court_price: 2000
- timezone: Europe/Belgrade
- announcement_deadline: -1d 12:00
- cancellation_deadline: -1d 23:00
- max_players_per_court: 4
- min_players_per_court: 2

**Note:** Settings are edited directly in Notion, no bot commands.

---

## User Onboarding

### start-onboarding ✅

Initialize conversation with bot and show pending business.

**Actor:** Any user
**Chat:** Private (DM with bot)

**Trigger:**
- User clicks deep link from fallback-notification
- User manually sends /start to bot
- First-time interaction with bot

**Related:** `fallback-notification`, `event-payment-notifications`, `payment-debt`

**Flow:**
1. User sends `/start` command to bot (in private chat)
2. Bot registers user as participant (findOrCreateParticipant with telegram ID, username, display name)
3. Bot sends welcome message
4. Bot looks up participant and resends any unpaid payment DMs with "I paid" button
5. Bot checks for unfinalized events owned by user and sends reminders with links
6. Conversation initialized → bot can now send personal notifications to this user

**Welcome message:**
```
Welcome to Squash Bot! 🎾

This bot helps organize squash events with automated scheduling and payment tracking.

Use /help to see available commands.
```

**Pending payments:** For each unpaid payment, bot resends the full personal payment DM (same format as `event-payment-notifications`) with the "✅ I paid" button.

For past announced events, the owner receives a reminder. Public games include a link to the announcement. Private games include commands to join if needed, finalize or cancel.

**Purpose:**
- Telegram bots can't initiate conversations with users
- User must send first message to bot
- After /start, bot can send personal payment notifications
- Critical for payment-personal-notifications delivery
- Reminds users of outstanding debts and unfinalized events on every /start

**Link to this feature:** Used in fallback-notification as deep link `https://t.me/{bot_username}?start`

---

## Collector & Owner

### collector-role ✅

Payment collector identity and payment info in DMs.

**Data model:**
- `Participant.paymentInfo` — free-text payment details (e.g., card number)
- `Scaffold.collectorId` — participant who collects payments for scaffold-based events
- `Event.collectorId` — inherited from scaffold, or from `default_collector_id` setting for ad-hoc events
- `Settings.default_collector_id` — fallback collector for events without scaffold

**Collector setup:**
- **Default collector:** The `default_collector_id` setting in the Settings table stores the participant ID of the fallback collector. It is configured directly in the database (or via Notion). This collector is used for ad-hoc events that have no scaffold.
- **Per-scaffold collector:** Each scaffold has a `collectorId` field (Relation to Participants). It can be set when creating or editing the scaffold. Events created from a scaffold inherit its `collectorId`.
- **Per-event collector:** Each event has a `collectorId` field. For scaffold-based events it is inherited from the scaffold; for ad-hoc events it comes from `default_collector_id`. It can also be overridden when editing the event.
- **Payment info:** The collector's `paymentInfo` field on their Participant record stores free-text payment details (e.g., card number, bank name). This is configured directly in the database.

**Flow:**
1. Event is created (from scaffold or manually)
2. `collectorId` is set (from scaffold or `default_collector_id` setting)
3. On finalize, personal payment DMs include collector's `paymentInfo` line:
   ```
   💳 Card: 1234-5678-9012-3456
   ```
4. If no collector or no `paymentInfo` — line is omitted

---

### owner-notifications ✅

Real-time DM notifications to event owner about participant/court changes with capacity warnings.

**Actor:** System (triggered by event actions)
**Chat:** Owner DM → Main chat (fallback)

**Triggers:**
- Participant joins/leaves event
- Court added/removed
- Event announced
- Event finalized

**Flow:**
1. Action occurs on event (join, leave, court change, finalize, announce)
2. `notifyOwner()` is called (fire-and-forget)
3. If actor is the owner → skip (no self-notification)
4. Format message with event date, action, participant/court balance
5. Check capacity: warn if over `maxPerCourt` (low attendance warning muted — see B1)
6. Try sending DM to owner
7. If DM fails → fallback to main chat

**Message formats:**
```
👤 @vasya joined Tue 21 Jan 21:00
   Participants: 5 · Courts: 2

🏟 Court added for Tue 21 Jan 21:00
   Participants: 5 · Courts: 3

🎾 Your event announced: Tue 21 Jan 21:00

✅ Tue 21 Jan finalized by @petya
```

---

## Service commands

### admin-say ✅

Send a message from the bot to the group chat or to a specific user via DM.

**Actor:** Admin
**Chat:** Private

**Flow (group message):**
1. Admin sends `/admin say Hello everyone!`
2. Bot sends "Hello everyone!" to the main group chat
3. Bot confirms to admin: "Message sent to group chat"

**Flow (DM to user):**
1. Admin sends `/admin say @username Hello!`
2. Bot looks up participant by username in the database
3. Bot sends "Hello!" as DM to the user using their telegram ID
4. Bot confirms to admin: "Message sent to @username"

**Fallback:**
- User not in DB → message sent to group chat with @mention ("User @username not found, sent to group chat")
- DM delivery fails → message sent to group chat with @mention

**Errors:**
- No text provided → "Usage: /admin say [text] or /admin say @username [text]"
- DM target with no text → same usage message
- Not admin → "This command is only available to administrators"

---

## Interactive Input

### wizard-input

Interactive parameter collection for commands. When a command is called without required arguments, bot guides the user through a step-by-step wizard to collect missing parameters.

**Actor:** Any user
**Chat:** Private or Main

**Two modes:**
- All args provided → execute immediately (backward compatible)
- Args missing → wizard collects parameters one by one

**Step types:**
- `select` — inline keyboard with options (e.g., choose day of week, choose scaffold)
- `text` — free text input (e.g., enter time, enter number of courts)

**Wizard flows:**
- `/event create` → day (select) → time (text) → courts (text) → event created
- `/scaffold create` → day (select) → time (text) → courts (text) → scaffold created
- `/event update ev_1` → edit menu with instant and wizard-based field changes
- `/scaffold update sc_1` → edit menu with instant and wizard-based field changes

**Cancel:**
- User clicks [Cancel] button on any step → wizard cancelled, handler not called
- User sends `/cancel` during wizard → wizard cancelled
- User sends any command (starts with `/`) during wizard → wizard silently cancelled, new command executes

**Validation:**
- Invalid input → bot shows error and re-prompts same step
- Example: courts = "abc" → "Must be a positive number", re-prompt

**Timeout:**
- Wizard abandoned after N minutes of inactivity → state cleared

**Testing:**
- Unit: WizardService (collect, handleInput, cancel, timeout), CommandService (orchestration), CommandRegistry, Wizard Renderer
- Integration: wizard flows tested in feature-specific files (e.g., `tests/integration/specs/scaffold-create.test.ts`)

---

## Non-functional requirements

### private-chat-commands ✅

Commands only work in private chat with the bot. Group chat is reserved for announcements and inline buttons.

**Scope:** All text commands (`/event`, `/scaffold`, `/start`, `/help`, `/myid`, `/getchatid`)

**Group chat behavior:**
- Text commands → bot replies: "This command is not supported in group chats. Please send it in a private message to the bot."
- Inline button callbacks → work as before (join, leave, courts, finalize, cancel, restore)

**Private chat behavior:**
- All commands work normally
- Command responses (confirmations, lists, errors) go to private chat
- Announcements and payment messages still go to the group (main chat)

**Implementation:** Single filter in `TelegramTransport.handleCommand()` — checks `ctx.chat.type !== 'private'`

---

### eager-registration ✅

Automatic participant registration on every bot interaction.

**Actor:** System (middleware)
**Trigger:** Any message or callback from a Telegram user

**Flow:**
1. User sends any message or clicks any inline button
2. Middleware extracts `telegram_id`, `username`, and `display_name` from the update
3. Middleware calls `ParticipantBusiness.ensureRegistered()` (single registration point)
4. `ensureRegistered()` delegates to `ParticipantRepo.findOrCreateParticipant()` which returns `{ participant, isNew }`
5. If the participant is new, a `participant_registered` log event is fired
6. Processing continues to the actual command/callback handler

**Implementation details:**
- Single registration point: only the grammY middleware in `TelegramTransport` calls `ensureRegistered()`
- Registration is wrapped in try/catch — failures are logged but do not block the user's action
- Profile data (username, display name) is updated on every interaction, keeping records current

---

### logging

Structured logging with JSON output and typed Telegram notifications.

**Logger (operational logs):**
- `logger.log(msg)` — info level, stdout
- `logger.warn(msg)` — warn level, stdout
- `logger.error(msg)` — error level, stderr + Telegram log chat

**Providers:**
- ConsoleProvider — JSON to stdout/stderr (`{"level":"info","ts":"...","msg":"..."}`)
- TelegramProvider — errors only, sent to log chat as safety net

**Event notifications (`transport.logEvent()`):**
- Typed events: `SystemEvent | BusinessEvent`
- SystemEvent: `bot_started`, `bot_stopped`, `unhandled_error`
- BusinessEvent: `event_created`, `event_announced`, `event_finalized`, `event_cancelled`, `event_restored`, `participant_joined`, `participant_left`, `court_added`, `court_removed`, `payment_received`, `payment_check_completed`, `scaffold_created`, `scaffold_toggled`, `scaffold_removed`, `participant_registered`
- Formatted by `formatLogEvent()` and sent to Telegram log chat

**Testing:**
- Unit: formatLogEvent formatter tests, ConsoleProvider JSON output tests, Logger routing tests
- Integration: verify `logEvent()` called with correct typed events for business operations
