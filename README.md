# Family Holiday Planner

A self-hosted web app for a household to plan its holidays in one place. It tracks each adult's annual leave, carried-forward days, bought (flexible) holiday and UK unpaid parental leave, alongside each child's school closures. It answers two questions: how much leave each adult has left, and which school closure days still have nobody covering them.

Status: design agreed, build not started.

Design spec: https://claude.ai/artifact/M9fi5yiejyCAZMBpKSzzwG

## Agreed scope (9 Dec 2026)

- Built for one household first, and packaged (Docker image plus a docker-compose file) so other families can run their own copy. A hosted SaaS version is possible later but not planned.
- Desktop first. A phone-friendly view is not needed for the first version (MVP).
- Annual leave is booked in half days. Allowances have no upper limit, and long-service extra days are supported.
- Each employer can have company days, such as half days on 24 and 31 December. Each one is set as free or taken from the allowance.
- Each employer has its own carry-over cap and expiry, for example 5 days to be used by 31 March.
- Unpaid parental leave follows the UK statutory rules:
  - 18 weeks per parent per child, until the child turns 18.
  - At most 4 weeks per child per year.
  - Taken in whole Monday-to-Friday weeks, with single days allowed for a disabled child.
  - 21 days' notice.
  - Weeks used with a previous employer still count towards the 18.
  - The app warns when a bank holiday falls inside a booked week.
- Working patterns and school attendance patterns repeat over one or more weeks, so 9-day fortnights, shift rotas and part-time days all fit.
- Each child has their own school calendar, so siblings at different schools (state and independent) are handled.
- Cover: when no parent is home, cover can be added from a saved list of people or as free text. Days a child is away on a school or club trip need no cover.
- Bank holidays come from the GOV.UK feed (https://www.gov.uk/bank-holidays.json). School dates are entered by hand for now, with calendar-feed (iCal) import planned for later.

## Planned stack

TypeScript throughout (SvelteKit or Next.js), with SQLite as the database and a separate, framework-free rules engine tested with Vitest.

## Disclaimer

The app applies statutory defaults. Employment contracts and workplace agreements can override them. It is not legal advice.
