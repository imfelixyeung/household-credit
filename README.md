# Household Credit System

A household chore and rewards application that helps families manage
responsibilities, award points, and redeem rewards.

The Phase 1 goal is to build a reliable, usable application for one
family while establishing the multi-household foundations needed to
support other families in the future.

## Table of Contents

-   [Product Overview](#product-overview)
-   [Phase 1 Goals](#phase-1-goals)
-   [Technology Stack](#technology-stack)
-   [Core Concepts](#core-concepts)
-   [User Roles and Permissions](#user-roles-and-permissions)
-   [Functional Requirements](#functional-requirements)
-   [Task Lifecycle](#task-lifecycle)
-   [Points and Ledger Rules](#points-and-ledger-rules)
-   [Reward Redemption](#reward-redemption)
-   [Multi-Tenancy and Organisation
Isolation](#multi-tenancy-and-organisation-isolation)
-   [Suggested Data Model](#suggested-data-model)
-   [Application Routes](#application-routes)
-   [Technical Architecture](#technical-architecture)
-   [Security and Data Integrity](#security-and-data-integrity)
-   [Out of Scope for Phase 1](#out-of-scope-for-phase-1)
-   [Suggested Build Sequence](#suggested-build-sequence)
-   [Acceptance Criteria](#acceptance-criteria)
-   [Future Enhancements](#future-enhancements)

---

## Product Overview

Household Credit System (HCS) is a family-focused chore and rewards
application.

Children earn points by completing household tasks. Parents can approve
task completions, award bonuses, apply penalties, and create rewards
that children can redeem using their accumulated points.

Every points movement is recorded in a ledger so that a member's balance
can be explained and audited.

The application is designed as a multi-tenant product. Each household is
represented by a Clerk Organisation, and household data must remain
isolated from every other household.

### Product principles

1.  **Simple for children:** children should quickly understand their
    tasks, points balance, and available rewards.
2.  **Flexible for parents:** parents can configure tasks, point values,
    approval requirements, and rewards.
3.  **Traceable:** every points movement must have a clear reason and
    ledger record.
4.  **Safe by default:** points balances cannot fall below zero.
5.  **Tenant-isolated:** one household must never be able to access
    another household's data.
6.  **Expandable:** the Phase 1 design should leave room for more
    advanced rules without building a complex rules engine prematurely.

## Phase 1 Goals

Deliver a responsive web application that supports:

-   Parent and child login accounts.
-   Clerk Organisations as households.
-   Multiple members within a household.
-   Household-specific tasks and assignments.
-   One-off and recurring tasks.
-   Fixed-point rewards for task completion.
-   Optional parent approval per task.
-   Parent-awarded bonuses and point deductions.
-   A points ledger and calculated balances.
-   A household reward catalogue.
-   Child reward redemption requests.
-   Parent approval or rejection of redemption requests.
-   Parent and child dashboards.

Phase 1 should prioritise correctness of permissions, task workflows,
points calculations, and ledger integrity over visual complexity.

## Technology Stack

---

Area Technology Responsibility

---

Web framework Next.js Application UI, server
rendering, route
handlers

Language TypeScript Type-safe application
code

Styling Tailwind CSS Responsive UI and
design system

Database Turso Cloud Hosted
SQLite-compatible
database

ORM Drizzle ORM Schema definitions and
database queries

API layer tRPC End-to-end typed
application procedures

Authentication Clerk Sign-in, sessions, user
identity

Organisations Clerk Organisations Household membership
and organisation
context
-----------------------------------------------------------------------

### Architectural notes

-   Use Clerk for authentication and organisation membership.
-   Treat the active Clerk Organisation as the current household
    context.
-   Store the Clerk Organisation ID on every household-owned database
    record.
-   Use Drizzle for all application database access.
-   Use tRPC procedures for typed client/server communication.
-   Keep database and business logic out of React components.
-   Use server-side authorisation checks for every protected operation.

## Core Concepts

### Household

A household is represented by a Clerk Organisation.

Each household has its own members, tasks, assignments, rewards,
redemptions, and ledger transactions.

### User

A person with a Clerk account. Each parent and each child has their own
login.

### Household membership

A user's membership of a Clerk Organisation. Household permissions are
determined by the user's role in that organisation and
application-specific checks.

### Task

A reusable definition of work that can be assigned to one or more
household members.

Examples:

-   Wash the dishes.
-   Vacuum the living room.
-   Put toys away.
-   Take out the rubbish.

### Task occurrence

A particular instance of a task that needs to be completed. Recurring
task definitions can produce multiple occurrences over time.

### Task completion

A member's submission that a task occurrence has been completed.
Depending on the task's approval setting, this may require parent
approval before points are awarded.

### Ledger transaction

An append-only record of a points increase or decrease.

### Reward

An item or privilege that a child can request in exchange for points.

### Redemption

A request by a child to claim a reward. Redemptions are subject to the
household's parent approval workflow.

## User Roles and Permissions

Phase 1 supports two application roles.

### Parent

Parents administer their household.

Parents can:

-   View the household dashboard.
-   View household members and their balances.
-   Create, edit, activate, and deactivate tasks.
-   Assign tasks to children.
-   Configure task recurrence.
-   Set the points awarded for task completion.
-   Decide whether each task requires approval.
-   Review and approve or reject task completions.
-   Award bonus points.
-   Deduct points, subject to the zero-balance rule.
-   View household ledger transactions.
-   Create, edit, activate, and deactivate rewards.
-   Approve or reject redemption requests.
-   Manage household settings and memberships through the appropriate
    Clerk organisation flows.

### Child

Each child has an individual login.

Children can:

-   View their own dashboard.
-   View tasks assigned to them.
-   View available household tasks, where applicable.
-   Mark assigned tasks as complete.
-   View the status of submitted completions.
-   View their own points balance and ledger.
-   Browse available rewards.
-   Request reward redemptions.
-   View their own redemption history.

Children must not be able to create or edit tasks, approve completions,
adjust points, manage rewards, or administer the household.

> Implementation note: do not assume that hiding a UI control provides
> security. Every tRPC procedure must enforce the required role and
> household access on the server.

## Functional Requirements

### 1. Authentication and household onboarding

-   Users sign in through Clerk.
-   A parent can create a Clerk Organisation for their household.
-   A household is identified by its Clerk Organisation ID.
-   Parents can invite other parents and children to the organisation.
-   Each child uses their own Clerk account.
-   The application must require an active organisation context before
    accessing household data.
-   The application should provide a clear empty state when a household
    has not yet configured tasks or rewards.

Clerk organisation roles should map to application permissions. Define
and document the supported organisation roles (for example, `parent` and
`child`) and enforce them consistently.

### 2. Task management

Parents can create and manage tasks.

Suggested task fields:

-   Name.
-   Description (optional).
-   Point value.
-   Task type: one-off or recurring.
-   Recurrence configuration, if recurring.
-   Assigned member or members.
-   Approval required: yes/no.
-   Due date or next due date (optional).
-   Active/inactive status.
-   Created by and timestamps.

Phase 1 point rules:

-   A task has a fixed point value.
-   Completing and approving a task awards that value.
-   A task may require approval or may award points automatically when
    marked complete.
-   Parents can change a task's configuration for future completions.
-   Historical ledger transactions must retain the points actually
    awarded at the time.

Task assignment options for Phase 1:

-   Assign to one child.
-   Assign to multiple children.
-   Leave available to any child to claim, if this behaviour is
    implemented explicitly.

For tasks assigned to multiple children, each child's completion and
reward must be tracked independently unless the parent has configured a
shared-task workflow.

### 3. One-off and recurring tasks

Support:

-   One-off tasks.
-   Daily recurring tasks.
-   Weekly recurring tasks.
-   Monthly recurring tasks.

A recurring task is a definition that creates separate task occurrences.
Completing one occurrence must not erase the task definition or its
history.

For Phase 1, use a clearly defined recurrence policy:

-   Generate or make the next occurrence available after the previous
    occurrence is completed, or according to its schedule.
-   Prevent duplicate completion and duplicate point awards for the same
    occurrence.
-   Allow a parent to skip, cancel, or deactivate an occurrence/task.
-   Store timestamps consistently and use the household's configured
    timezone when determining calendar-based recurrence.

Custom schedules and complex recurrence rules can be added later.

### 4. Task completion and approval

Each task specifies whether approval is required.

**Approval required**

1.  Child marks the task occurrence as complete.
2.  Completion enters a pending-approval state.
3.  Parent reviews the submission.
4.  Parent approves or rejects it.
5.  On approval, the system creates the points ledger transaction.
6.  On rejection, no points are awarded. The parent may provide a
    reason.

**Approval not required**

1.  Child marks the task occurrence as complete.
2.  The system creates the points ledger transaction immediately.
3.  The occurrence is marked complete.

The server must ensure that an occurrence can only be rewarded once,
even if the user double-clicks, retries a request, or submits concurrent
requests.

### 5. Manual point adjustments

Parents can award or deduct points manually.

Examples:

-   Bonus for helping without being asked: +5 points.
-   Penalty for leaving toys out: -2 points.
-   Special achievement: +10 points.

Every adjustment must include:

-   Household.
-   Member receiving the adjustment.
-   Signed point amount.
-   Reason or description.
-   Parent who created it.
-   Creation timestamp.

A deduction must never reduce a member's balance below zero. If the
requested deduction exceeds the available balance, reject it with a
clear message. Do not silently reduce the deduction or create a negative
balance.

### 6. Points ledger and balances

The ledger is the source of truth for points.

Supported Phase 1 transaction types:

-   `TASK_REWARD`
-   `MANUAL_BONUS`
-   `MANUAL_DEDUCTION`
-   `REWARD_REDEMPTION`
-   `REVERSAL` (for correcting an earlier transaction)

Ledger requirements:

-   Transactions are append-only.
-   Do not edit or delete posted transactions.
-   Correct mistakes by creating a compensating/reversal transaction
    with a reference to the original transaction.
-   Every transaction records its household, member, amount, type,
    reason, actor, and timestamp.
-   Store the actual point amount awarded or deducted. Do not
    recalculate historical transactions using the task's current point
    value.
-   Calculate a member's balance as the sum of their ledger
    transactions.
-   Ensure point-awarding and point-deducting operations are atomic.
-   Ensure a transaction cannot be posted twice for the same task
    completion or redemption.

The application may cache or maintain a balance projection for
performance in the future, but the ledger remains authoritative. If a
cached balance is introduced, it must be reconcilable against the
ledger.

### 7. Rewards catalogue

Parents can create rewards for their household.

Suggested reward fields:

-   Name.
-   Description (optional).
-   Image URL or stored image reference (optional).
-   Point cost.
-   Active/inactive status.
-   Optional redemption limit.
-   Created by and timestamps.

Children can browse active rewards and see:

-   Reward name and description.
-   Point cost.
-   Their current balance.
-   Whether they have enough points to request it.

### 8. Reward redemption

Redemption lifecycle:

-   `PENDING`
-   `APPROVED`
-   `REJECTED`
-   `FULFILLED`
-   `CANCELLED` (optional for Phase 1)

Recommended Phase 1 workflow:

1.  Child requests a reward.
2.  The request is recorded as pending.
3.  Parent approves or rejects it.
4.  On approval, the system checks the child's current balance again.
5.  If sufficient points are available, the system deducts the reward
    cost and creates a ledger transaction.
6.  The parent fulfils the reward and marks it fulfilled.

The deduction and approval transition must happen atomically. A
redemption must not deduct points more than once.

If the child no longer has enough points when the parent approves the
request, approval must fail and the request should remain pending or be
returned to a clearly defined review state.

Rejected requests do not deduct points.

### 9. Dashboards

**Parent dashboard**

Show:

-   Household member balances.
-   Tasks due or outstanding.
-   Pending task approvals.
-   Pending redemption requests.
-   Recent ledger activity.
-   Quick actions to create tasks, adjust points, and create rewards.

**Child dashboard**

Show:

-   Child's current points balance.
-   Tasks assigned to the child.
-   Task due dates and completion status.
-   Pending task approvals.
-   Available rewards.
-   Recent points history.
-   Redemption request status.

Keep the child interface simple, clear, and encouraging.

## Task Lifecycle

Suggested task occurrence states:

-   `OPEN` --- available to be completed.
-   `PENDING_APPROVAL` --- child submitted completion and parent review
    is required.
-   `COMPLETED` --- completion accepted and any required points have
    been awarded.
-   `REJECTED` --- parent rejected the submitted completion.
-   `CANCELLED` --- parent cancelled the occurrence.

For tasks that do not require approval, the transition can be `OPEN` →
`COMPLETED`.

For tasks that require approval, the transition is `OPEN` →
`PENDING_APPROVAL` → `COMPLETED` or `REJECTED`.

A rejected occurrence should have a documented retry policy. For
example, it may return to `OPEN` so the child can try again, while
preserving the rejected submission in history.

## Points and Ledger Rules

These rules are fundamental and must be enforced in server-side business
logic.

1.  A member's points balance cannot be less than zero.
2.  Points are only awarded for a task when its completion is approved,
    or immediately when approval is not required.
3.  Each task occurrence can generate at most one task reward
    transaction.
4.  A reward redemption can generate at most one deduction transaction.
5.  Manual adjustments require a reason.
6.  Historical transactions are never edited or deleted.
7.  Corrections use reversal or compensating transactions.
8.  The transaction amount is stored as an integer number of points.
9.  Balance checks and ledger inserts must occur in one database
    transaction.
10. All ledger operations must be scoped to the active household.

### Example ledger

Date Description Type Change Balance

---

1 May Washed dishes Task reward +5 5
2 May Vacuumed living room Task reward +5 10
2 May Toys not put away Manual deduction -2 8
3 May Ice cream Reward redemption -5 3
4 May Helped without being asked Manual bonus +5 8

The figures are illustrative.

## Multi-Tenancy and Organisation Isolation

Clerk Organisations provide the household boundary.

### Required behaviour

-   Each household maps to one Clerk Organisation.
-   All household-owned records include an `org_id` containing the Clerk
    Organisation ID.
-   Every read and write is scoped to the active organisation.
-   The server verifies that the signed-in user is a member of the
    active organisation.
-   The server verifies that the user's organisation role permits the
    requested action.
-   Never trust a household or organisation ID supplied by the browser
    without validating it against the authenticated Clerk session and
    membership.
-   Queries must not return records belonging to another organisation.
-   Background jobs must carry and validate the relevant organisation
    ID.

Use a shared database with logical tenant isolation for Phase 1. Do not
create a separate database per household.

### Important Clerk consideration

Clerk Organisations provide identity, membership, invitations, and
organisation roles. Application records still need their own
organisation ID and server-side authorisation checks.

Do not assume Clerk automatically protects Turso records. The
application must enforce tenant isolation in its data access layer and
tRPC procedures.

## Suggested Data Model

The following is a starting point for the Drizzle schema. Names and
columns can be refined during implementation.

All household-owned tables should contain `orgId` referencing the Clerk
Organisation ID.

### `tasks`

-   `id`
-   `orgId`
-   `name`
-   `description`
-   `points`
-   `taskType` (`ONE_OFF` or `RECURRING`)
-   `recurrenceType` (nullable)
-   `recurrenceConfig` (nullable; structured configuration)
-   `approvalRequired`
-   `isActive`
-   `createdBy`
-   `createdAt`
-   `updatedAt`

### `task_assignments`

-   `id`
-   `orgId`
-   `taskId`
-   `memberUserId`
-   `createdAt`

### `task_occurrences`

-   `id`
-   `orgId`
-   `taskId`
-   `assignedMemberUserId`
-   `dueAt` (nullable)
-   `status`
-   `completedAt` (nullable)
-   `approvedAt` (nullable)
-   `approvedBy` (nullable)
-   `createdAt`
-   `updatedAt`

### `task_completions`

-   `id`
-   `orgId`
-   `taskOccurrenceId`
-   `submittedBy`
-   `status`
-   `submittedAt`
-   `reviewedBy` (nullable)
-   `reviewedAt` (nullable)
-   `reviewReason` (nullable)

This table can be combined with `task_occurrences` if the initial
workflow does not require a separate submission history. Keeping them
separate is more extensible if retries and multiple submissions are
later supported.

### `rewards`

-   `id`
-   `orgId`
-   `name`
-   `description`
-   `imageUrl` (nullable)
-   `pointCost`
-   `isActive`
-   `createdBy`
-   `createdAt`
-   `updatedAt`

### `redemptions`

-   `id`
-   `orgId`
-   `rewardId`
-   `memberUserId`
-   `pointCostSnapshot`
-   `status`
-   `requestedAt`
-   `reviewedBy` (nullable)
-   `reviewedAt` (nullable)
-   `fulfilledAt` (nullable)

Store the reward cost at the time of request so later catalogue changes
do not alter an existing request.

### `ledger_transactions`

-   `id`
-   `orgId`
-   `memberUserId`
-   `type`
-   `points` (signed integer)
-   `description`
-   `referenceType` (nullable)
-   `referenceId` (nullable)
-   `idempotencyKey` (unique within the appropriate scope)
-   `createdBy`
-   `createdAt`

Use database constraints and indexes to help prevent duplicate
transactions. For example, a task reward should be unique for its task
occurrence and member.

### `household_settings` (optional)

-   `id`
-   `orgId`
-   `timezone`
-   `pointsName`
-   `createdAt`
-   `updatedAt`

The Clerk Organisation remains the authoritative source for organisation
membership. Avoid duplicating Clerk user and membership records unless
there is a clear application requirement.

## Application Routes

Suggested Next.js App Router structure:

```text
src/
  app/
    (auth)/
      sign-in/
      sign-up/

    (app)/
      [orgSlug]/
        layout.tsx
        dashboard/
          page.tsx

        tasks/
          page.tsx
          new/
            page.tsx
          [taskId]/
            page.tsx

        approvals/
          page.tsx

        rewards/
          page.tsx
          new/
            page.tsx

        redemptions/
          page.tsx

        ledger/
          page.tsx

        members/
          page.tsx

        settings/
          page.tsx

  components/
    ui/
    layout/
    dashboard/
    tasks/
    rewards/
    ledger/

  server/
    api/
      routers/
      trpc.ts
    db/
      index.ts
      schema.ts
    services/
      points.ts
      tasks.ts
      rewards.ts
      authorisation.ts

  lib/
    auth/
    validations/
    utils/
```

This is a suggested organisation, not a requirement to create every
directory immediately.

## Technical Architecture

### Request flow

1.  User signs in through Clerk.
2.  Clerk provides the authenticated user and active organisation
    context.
3.  The Next.js application calls a tRPC procedure.
4.  The tRPC context resolves the authenticated user, active
    organisation, and organisation role.
5.  The procedure validates the input.
6.  Server-side authorisation checks the user's role and household
    membership.
7.  Business logic calls the appropriate service.
8.  Drizzle executes database operations against Turso.
9.  The response is returned through tRPC.

### tRPC procedure conventions

Use reusable procedure helpers such as:

-   `publicProcedure` --- unauthenticated operations, only where
    genuinely required.
-   `protectedProcedure` --- requires a signed-in user.
-   `householdProcedure` --- requires an authenticated user and active
    organisation membership.
-   `parentProcedure` --- requires a parent/admin role in the active
    organisation.
-   `childProcedure` --- requires a child role in the active
    organisation.

These helpers should derive identity and organisation context from the
authenticated server-side session, not from untrusted client input.

### Business logic

Keep important operations in server-side services rather than directly
in tRPC resolvers.

Suggested services:

-   `taskService`
-   `taskCompletionService`
-   `pointsService`
-   `rewardService`
-   `redemptionService`

For example, approving a task should be a single business operation
that:

1.  Verifies the parent has permission.
2.  Loads the task occurrence within the active organisation.
3.  Confirms it is awaiting approval.
4.  Determines the applicable point value.
5.  Creates the ledger transaction.
6.  Marks the occurrence complete.
7.  Commits all changes atomically.

## Security and Data Integrity

Security and data integrity are core requirements, not later
enhancements.

### Authentication and authorisation

-   Require Clerk authentication for application data.
-   Validate active organisation membership server-side.
-   Enforce parent/child permissions on every protected procedure.
-   Validate access to individual records using both record ID and
    organisation ID.
-   Do not expose Clerk secret keys or database credentials to the
    browser.

### Database integrity

-   Use foreign keys where supported by the chosen Turso/SQLite
    configuration.
-   Add indexes for `orgId`, member IDs, task IDs, statuses, and
    timestamps where useful.
-   Add uniqueness constraints for idempotency and duplicate prevention.
-   Use database transactions for multi-step points operations.
-   Validate all input with a runtime schema validation library, such as
    Zod.
-   Use integer point values, not floating-point values.

### Ledger integrity

-   Never update or delete a posted ledger transaction.
-   Use compensating transactions for corrections.
-   Ensure all point changes go through one central points service.
-   Do not allow UI code or general-purpose CRUD procedures to write
    arbitrary ledger entries.
-   Reconcile balances against the ledger in tests.

### Privacy

-   Collect only the personal information required to operate the
    service.
-   Do not expose child information publicly.
-   Keep household data private to its members.
-   Plan for account deletion and data export before a public launch.
-   Review applicable privacy and child-safety requirements before
    making the service available to other families.

## Out of Scope for Phase 1

Do not build these features yet:

-   Complex conditional rule engine.
-   Tiered/time-based automatic point calculations.
-   Automatic recurring penalties.
-   Streaks and achievement systems.
-   Leaderboards.
-   Family challenges.
-   Savings goals.
-   Push notifications.
-   Subscription billing.
-   Public marketplace or community features.
-   Native iOS or Android applications.
-   Advanced analytics.
-   Multiple currencies or monetary payments.

The data model and service boundaries should allow these to be
introduced later without rewriting the core ledger or household model.

## Suggested Build Sequence

### Milestone 1: Project foundation

-   Create the Next.js TypeScript project.
-   Configure Tailwind CSS.
-   Configure Drizzle ORM and Turso.
-   Configure Clerk authentication.
-   Enable Clerk Organisations.
-   Establish tRPC and server context.
-   Create the initial database schema and migrations.
-   Implement household-scoped and role-scoped procedure helpers.

**Done when:** a parent can sign in, create or select a household,
invite a child, and access a protected household dashboard.

### Milestone 2: Tasks

-   Create and edit tasks.
-   Assign tasks to children.
-   Support one-off tasks.
-   Support basic daily, weekly, and monthly recurrence.
-   Create task occurrences.
-   Implement completion submission.
-   Implement optional approval.

**Done when:** a child can see and complete an assigned task, and the
parent can review it when approval is required.

### Milestone 3: Points ledger

-   Implement the central points service.
-   Award points for approved completions.
-   Award points automatically for tasks without approval.
-   Implement parent bonuses and deductions.
-   Enforce the zero-balance rule.
-   Implement idempotency and transaction safety.
-   Display balances and ledger history.

**Done when:** every points change is traceable and duplicate or invalid
point changes are prevented.

### Milestone 4: Rewards

-   Create and manage rewards.
-   Display rewards to children.
-   Submit redemption requests.
-   Approve or reject requests.
-   Deduct points atomically on approval.
-   Track fulfilment.

**Done when:** a child can request an affordable reward and the parent
can approve it without the possibility of a duplicate deduction.

### Milestone 5: Dashboards and polish

-   Complete parent dashboard.
-   Complete child dashboard.
-   Add useful empty, loading, and error states.
-   Improve responsive layouts.
-   Add confirmation dialogs for sensitive actions.
-   Add automated tests for critical workflows.

**Done when:** the application can be used comfortably on desktop,
tablet, and mobile.

## Acceptance Criteria

Phase 1 is considered complete when all of the following are true:

### Household and access

-   [ ] A parent can create a household using Clerk Organisations.
-   [ ] A parent can invite a child with an individual login.
-   [ ] A child can sign in independently.
-   [ ] A user cannot access a household they do not belong to.
-   [ ] A child cannot perform parent-only operations.

### Tasks

-   [ ] A parent can create, edit, and deactivate a task.
-   [ ] A task can be assigned to a child.
-   [ ] One-off tasks work correctly.
-   [ ] Basic recurring tasks generate distinct occurrences.
-   [ ] Each task can require approval or skip approval.
-   [ ] A child can submit a task completion.
-   [ ] A parent can approve or reject a pending completion.
-   [ ] A task occurrence cannot award points more than once.

### Points and ledger

-   [ ] Approved task completions award the configured points.
-   [ ] Tasks without approval award points on completion.
-   [ ] Parents can award bonus points.
-   [ ] Parents can deduct points.
-   [ ] No operation can create a negative balance.
-   [ ] Every points change creates a ledger transaction.
-   [ ] Historical ledger transactions cannot be edited or deleted
        through the application.
-   [ ] Corrections can be recorded through reversal transactions.
-   [ ] Displayed balances reconcile with ledger totals.

### Rewards

-   [ ] A parent can create and deactivate rewards.
-   [ ] Children can view available rewards.
-   [ ] Children can request a reward.
-   [ ] Parents can approve or reject a request.
-   [ ] Rejected requests do not deduct points.
-   [ ] Approved requests deduct points exactly once.
-   [ ] A child cannot redeem a reward they cannot afford.

### Reliability

-   [ ] Duplicate submissions do not create duplicate awards.
-   [ ] Concurrent redemption approvals cannot overspend a balance.
-   [ ] Multi-step points operations are atomic.
-   [ ] Critical business logic has automated tests.
-   [ ] Household data isolation is tested at the API/data-access level.

## Future Enhancements

Potential future features, after Phase 1 is stable:

### Advanced rules

-   Fixed, tiered, time-based, and conditional rules.
-   Rules with effective dates and versioning.
-   Automatic daily calculations with parent confirmation.
-   Configurable penalties and bonuses.
-   Rule execution history.

### Engagement

-   Savings goals.
-   Streaks and achievements.
-   Family challenges.
-   Optional leaderboards.
-   Child-friendly celebrations and animations.

### Platform

-   Household subscription plans.
-   Billing and plan limits.
-   Additional caregiver roles.
-   Multiple households per user.
-   Email and push notifications.
-   Data export and account deletion.
-   Progressive Web App enhancements.

---

## Development Guiding Principles

When making implementation decisions, follow these principles:

1.  Keep Phase 1 small and usable.
2.  Keep business logic separate from UI components.
3.  Enforce household isolation on the server.
4.  Route every points change through the central points service.
5.  Treat the ledger as the authoritative points record.
6.  Make points operations atomic and idempotent.
7.  Preserve historical values when task or reward configuration
    changes.
8.  Prefer explicit, understandable workflows over premature automation.
9.  Add tests for permissions, points calculations, and duplicate
    operations.
10. Design for extension, but only implement features required by the
    current phase.

**The first release succeeds when a family can create tasks, complete
them, approve them where required, earn and spend points, and clearly
trace every balance change.**
