# Interpreter Management API

[![CI](https://github.com/EBUKA-EU/nestjs-backend-api/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/EBUKA-EU/nestjs-backend-api/actions/workflows/ci.yml)

A REST API for managing language interpreters: their profiles, languages, certifications, performance ratings and call history. Built with NestJS, TypeScript and MongoDB, with JWT authentication and role-based access control.

**[Live app](https://langlocalhub.netlify.app)** · **[Live API](https://nestjs-backend-api-wotz.onrender.com)** · **[Frontend code](https://github.com/EBUKA-EU/LangLocalHub)**

The first request may be slow if the server has been idle.

## Features

- **Interpreter management:** create, read, update and delete profiles, and record calls and badges.
- **Accounts:** registration and login with hashed passwords and tokens that expire after one hour.
- **Role-based access:** only admins can change data or see private details.
- **Private by default:** emails, addresses and call records are never loaded for non-admins. Public fields are an explicit list, so a new field stays private until it is added.
- **Validation:** every request is checked, and errors name the field that is wrong.
- **Login protection:** each visitor gets five login and five registration attempts per minute.
- **Tested:** unit and end-to-end tests that need no database.

## Technologies

| Area | Used |
|---|---|
| Framework | NestJS 11, TypeScript |
| Database | MongoDB with Mongoose |
| Authentication | Passport JWT, bcrypt |
| Validation | class-validator, class-transformer |
| Rate limiting | @nestjs/throttler |
| Testing | Jest, Supertest |
| Hosting | Render, MongoDB Atlas |

## API

| Method | Endpoint | Who can use it | What it does |
|---|---|---|---|
| POST | `/register` | Everyone | Create an account |
| POST | `/login` | Everyone | Log in and get a token |
| GET | `/users` | Admin | List users, without passwords |
| PATCH | `/users/:id/role` | Admin | Make a user an admin, or an admin a user |
| GET | `/interpreters` | Everyone* | List interpreters, newest first |
| GET | `/interpreters/:id` | Everyone* | Get one interpreter |
| POST | `/interpreters` | Admin | Add an interpreter |
| PATCH | `/interpreters/:id` | Admin | Update an interpreter |
| DELETE | `/interpreters/:id` | Admin | Delete an interpreter |
| GET | `/interpreters/:id/badges` | Everyone | List badges |
| POST | `/interpreters/:id/badges` | Admin | Add a badge |
| GET | `/interpreters/:id/calls` | Admin | List calls, newest first |
| POST | `/interpreters/:id/calls` | Admin | Record a call |

\* Only admins see emails, addresses and call records.

Send the token with protected requests as `Authorization: Bearer <token>`.

| Error | Meaning |
|---|---|
| 400 | Invalid data or id |
| 401 | Not logged in, or the token is invalid or expired |
| 403 | Logged in, but not an admin, or an admin changing their own role |
| 404 | Interpreter or user not found |
| 409 | Email already in use |
| 429 | Too many login or registration attempts |

### Example: log in

`POST /login`

```json
{
  "email": "ada@example.com",
  "password": "Str0ng#Pass"
}
```

Response:

```json
{
  "message": "Login successful",
  "token": "<token>",
  "role": "user",
  "user": { "name": "Ada Obi", "email": "ada@example.com" }
}
```

### Example: add an interpreter

`POST /interpreters` with an admin token

```json
{
  "first_name": "Grace",
  "last_name": "Eze",
  "email": "grace@example.com",
  "is_active": true,
  "type": "remote",
  "address": {
    "country": "Canada",
    "city": "Halifax",
    "province": "NS",
    "postal_code": "B3H 0A1"
  },
  "languages": [{ "native": "Igbo", "target": "English" }],
  "performance": { "professionalism": 90, "accuracy": 95 }
}
```

## Run it locally

You need Node.js 22 or later, [pnpm](https://pnpm.io/installation), and a MongoDB database (local or [Atlas](https://www.mongodb.com/atlas)).

1. Clone the project and install its packages:

   ```bash
   git clone https://github.com/EBUKA-EU/nestjs-backend-api.git
   cd nestjs-backend-api
   pnpm install
   ```

2. Copy `.env.example` to a new file named `.env` and fill it in:

   | Variable | Value |
   |---|---|
   | `PORT` | Port to run on, such as `3000` |
   | `JWT_SECRET` | A long random string used to sign tokens |
   | `DATABASE_URL` | MongoDB address, including the database name |
   | `NODE_ENV` | `development` or `production` |

3. Start the API:

   ```bash
   pnpm run start:dev
   ```

   Opening http://localhost:3000 should show `Hello World!`.

### Create the first admin

New accounts always get the `user` role. Register an account, then change its role in the database:

```js
db.users.updateOne({ email: "ada@example.com" }, { $set: { role: "admin" } })
```

This is only needed once: an admin can change other users' roles with `PATCH /users/:id/role`. The API uses a new role right away, but log in again so a website that saved the old role shows the right options.

## Tests

No database or `.env` file is needed.

```bash
pnpm test            # unit tests
pnpm run test:e2e    # end-to-end tests
```

The end-to-end tests send real HTTP requests through the app's authentication, roles, validation and Mongoose models. Only the connection to the database server is replaced.

GitHub Actions runs the lint check, build and all tests on every push to `main` and on pull requests.

## Project structure

```text
src/
  auth/            Registration, login, tokens, roles and attempt limits
  interpreters/    Interpreter profiles, calls and badges
  common/          Small shared helpers
  app.setup.ts     CORS and validation settings
  main.ts          Starts the app
scripts/           Database migration
test/              End-to-end tests
```

Controllers handle requests, services hold the logic, DTOs validate input, and schemas define what is stored.

## Design decisions

- **The user's role is read from the database on every logged-in request**, not from the token, so a role change or a deleted account takes effect at once. The cost is one small query per request.
- **Admins cannot change their own role**, so the last admin cannot lock everyone out.
- **Calls and badges are stored inside the interpreter**, because they are always read together with it.
- **Edits keep history.** An update can send the full list of calls and badges without dates. The API matches them to the stored ones so the original dates are kept.
- **Rate limits use Cloudflare's visitor address.** Every request reaches the app through a proxy, and the usual `X-Forwarded-For` header can contain fake addresses.

## Known limitations

- Lists are not split into pages, and an interpreter's calls share one document, so very large histories would need a separate collection.
- Attempt counts are kept in memory, so they reset on restart and are not shared between servers.

## Author

Designed and built by Ebuka Emmanuel Ugwu ([@EBUKA-EU](https://github.com/EBUKA-EU)).
