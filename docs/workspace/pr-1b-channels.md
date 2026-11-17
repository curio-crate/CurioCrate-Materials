# PR 1b: Channels, group chats and user groups

Branch `workspace/phase-1b-channels` → `main` (stacked on PR 1a). Part of Phase 1 (Chat).

## What this PR does

1. **Channel management in chat.** New channel (public or private, topic, purpose, people), browse and join public
   channels, leave, add and remove people, rename (created channels only), edit topic and purpose, archive and
   unarchive. Everything in a details column next to the conversation (members with presence dots, one-click DM) and
   two drawers that reuse the Studio drawer shell. The three original channels keep their names and cannot be archived
   or left (#Everyone).
2. **Group chats** for three or more people; the same people always get the same chat.
3. **User groups** (`@kit-team`): admins and heads manage them on Team & roles (handle, name, members). `@curriculum`,
   `@production` and `@admins` resolve from roles and need no setup. `resolveHandle()` is what mentions (PR 1c) use.
4. **Live list.** Channel and membership changes arrive as events; the sidebar reloads its list without a refresh.
5. **Routes.** `GET/POST /api/admin/chat/channels` (list, browse, create channel or group),
   `GET/PATCH/POST /api/admin/chat/channels/[id]` (details, edit, join/leave/archive/add/remove). All check the
   Studio cookie and same-origin; permissions are enforced in `src/lib/team/channels.ts` and `groups.ts`.

## Who may do what

| Action | Viewer | Creator | Staff (heads) | Admin |
| --- | --- | --- | --- | --- |
| Read public channels, join/leave them | yes | yes | yes | yes |
| Create a public or private channel, group chat | no | yes | yes | yes |
| Edit topic/purpose of a channel they can read | no | yes | yes | yes |
| Add people to a public channel or group they are in | yes | yes | yes | yes |
| Add/remove people in a private channel | owner only | owner only | yes | yes |
| Archive a created channel | owner only | owner only | yes | yes |
| Manage user groups | no | no | yes | yes |

## Schema and migration plan

- `drizzle/0010_workspace_user_groups.sql`: `user_groups`, `user_group_members`. Additive. Applied by the build.

## Tests

- `tests/workspace-channels.test.ts` (new): browse listing (joined flag, member count, private channels excluded),
  handle cleaning, reserved handles, who manages groups, member changes, handle resolution for groups and departments.
- `tests/workspace-foundations.test.ts` (PR 1a) already covers create/join/leave/archive/group rules.

## Known limits

- The details column hides on narrow screens (under 900 px) in favour of the conversation; Studio is a desktop tool.
- Owner checks for private channels run on the server; the details column shows owner actions to heads and admins and
  relies on the server's answer for everyone else (an error message appears if refused).
