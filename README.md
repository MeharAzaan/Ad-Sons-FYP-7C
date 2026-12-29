# Module 1 — Authentication & Roles

> **Note:** This package is one module of the larger AD & Sons system
> (Commission Shop + AD & Sons Traders). It does not run on its own — the
> complete system is formed by combining all five modules with the shared
> backend, frontend shell and PostgreSQL database. Default password values
> and business contact details in the copied code have been replaced with
> placeholders (`CHANGE_ME` / `contact@example.com`); set real values only in
> your private deployment, never in a public repository.
>
> Shared files included with this module: backend/src/common/prisma, backend/src/common/util, frontend/src/lib/api.ts.


## Purpose

This module controls who can enter the system and what each person is allowed
to do. The system has five kinds of users: three staff roles (CEO, Senior
Admin, Admin) who run the businesses, and two portal accounts (grower and shop
customer) who can only see their own ledger. All permission checks are enforced
on the server; hiding a button in the UI is never the only protection.

## Features

- Staff login with email and password (JWT bearer tokens).
- Three staff roles: `CEO`, `SENIOR_ADMIN`, `ADMIN`, with CEO-only actions
  (for example Management and CEO Khata) rejected for other roles with HTTP 403.
- Forgot-password flow: a 5-minute one-time code (OTP) is emailed to the user
  through SMTP (Gmail App Password), then the password is reset with that code.
  Requesting a new code invalidates the previous one.
- Login throttling to slow down repeated wrong-password attempts.
- Separate portal authentication for growers and shop customers, with their own
  JWT strategies; portal tokens cannot be used on staff endpoints.
- "Sign out everywhere" support through a per-user token version that is
  checked on every request.
- Trusted-device records for staff logins.

## Backend code (in `backend/src/`)

| Folder | Responsibility |
|---|---|
| `auth/` | Staff login, forgot/reset password, JWT strategy, login throttle |
| `portal/` | Grower portal authentication and endpoints |
| `shop-portal/` | Shop-customer portal authentication and endpoints |
| `customers/customer-login.service.ts` | Creating/resetting grower portal logins |
| `common/guards/`, `common/decorators/` | Role guard and `@Roles()` decorator |
| `common/mail/`, `common/otp/` | OTP email sending (nodemailer/SMTP) and OTP handling |

## Frontend screens (in `frontend/src/app/`)

| Route | Screen |
|---|---|
| `/login` | Staff sign-in |
| `/forgot-password` | Staff forgot-password (OTP) |
| `/khata/login` | Grower portal sign-in, forgot and reset modes |
| `/my-account/login` | Shop-customer portal sign-in |

## Roles & permissions

| Role | Access |
|---|---|
| CEO | Full access, including Management, CEO Khata, Business Overview, destructive actions |
| Senior Admin | Daily operations; CEO-only screens and actions are blocked (403) |
| Admin | Daily operations; CEO-only screens and actions are blocked (403) |
| Grower (portal) | Own khata only, through `/khata/login` |
| Shop Customer (portal) | Own credit account only, through `/my-account/login` |

## Database models used

`User` (with `Role` and `UserStatus` enums), `TrustedDevice`, `CustomerLogin`,
`ShopCustomerLogin`, `DeviceToken`.
