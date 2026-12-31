import { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Model, Types } from 'mongoose';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppController } from '../src/app.controller';
import { AppService } from '../src/app.service';
import { configureApp } from '../src/app.setup';
import { AuthModule } from '../src/auth/auth.module';
import { Role } from '../src/auth/roles.enum';
import { User } from '../src/auth/user.schema';
import { Interpreter } from '../src/interpreters/interpreter.schema';
import { InterpretersModule } from '../src/interpreters/interpreters.module';
import { OfflineDatabaseModule, storeInMemory } from './in-memory-database';

const MISSING_ID = '507f1f77bcf86cd799439011';

const newUser = {
  firstName: 'Ada',
  lastName: 'Obi',
  email: 'ada@example.com',
  password: 'Abcdef1!',
};

const newCall = {
  client_id: 'client-1',
  start_time: '9:30 AM',
  mins: 10,
  rate_per_min: 0.5,
  pay: 5,
  status: 'completed successfully',
  billable: 'yes',
  dropped: 'no',
  service_type: 'phone',
  client_feedback: 'Very helpful',
};

const newInterpreter = {
  first_name: 'Grace',
  last_name: 'Eze',
  email: 'grace@example.com',
  is_active: true,
  type: 'remote',
  address: {
    country: 'Canada',
    city: 'Halifax',
    province: 'NS',
    postal_code: 'B3H 0A1',
  },
  languages: [{ native: 'Igbo', target: 'English' }],
  performance: { professionalism: 90, accuracy: 95 },
  badges: [{ badge_name: 'Gold', date_attained: '2023-03-03T12:00:00Z' }],
  calls: [{ ...newCall, call_date: '2024-01-01T12:00:00Z' }],
};

// The response fields these tests read
interface Body {
  _id: string;
  call_id: string;
  calls: Body[];
  message: string;
  token: string;
}

describe('API (e2e)', () => {
  let app: INestApplication<App>;
  let users: Record<string, unknown>[];
  let interpreters: unknown[];
  let admin: string;
  let user: string;

  // One account per role, stored before each test
  const accountIds = {
    [Role.Admin]: new Types.ObjectId(),
    [Role.User]: new Types.ObjectId(),
  };
  // Accounts added by the test itself
  const registered = () => users.slice(Object.keys(accountIds).length);

  const tokenFor = (role: Role, expiresIn = 60) =>
    `Bearer ${app.get(JwtService).sign({ sub: accountIds[role], role }, { expiresIn })}`;

  const send = (
    method: 'get' | 'post' | 'patch' | 'delete',
    path: string,
    token?: string,
    body?: object,
  ) => {
    const call = request(app.getHttpServer())[method](path);
    if (token) void call.set('Authorization', token);
    return call.send(body);
  };

  // Adds an interpreter as an admin and returns its path
  const addInterpreter = async () => {
    const response = await send(
      'post',
      '/interpreters',
      admin,
      newInterpreter,
    ).expect(201);
    return `/interpreters/${(response.body as Body)._id}`;
  };

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [() => ({ JWT_SECRET: 'secret-for-tests-only' })],
        }),
        OfflineDatabaseModule,
        AuthModule,
        InterpretersModule,
      ],
      controllers: [AppController],
      providers: [AppService],
    }).compile();

    app = module.createNestApplication({ logger: false });
    configureApp(app);
    await app.init();

    users = storeInMemory(app.get<Model<User>>(getModelToken(User.name)));
    for (const role of [Role.Admin, Role.User]) {
      users.push({
        _id: accountIds[role],
        firstName: 'Test',
        lastName: role,
        email: `${role}@example.com`,
        password: 'stored-hash',
        role,
      });
    }
    interpreters = storeInMemory(
      app.get<Model<Interpreter>>(getModelToken(Interpreter.name)),
    );
    admin = tokenFor(Role.Admin);
    user = tokenFor(Role.User);
  });

  afterEach(() => app.close());

  it('GET / responds', () => send('get', '/').expect(200, 'Hello World!'));

  it('lets only known websites call the API from a browser', async () => {
    const allowedOrigin = async (origin: string) =>
      (await send('get', '/').set('Origin', origin)).headers[
        'access-control-allow-origin'
      ];

    expect(await allowedOrigin('https://langlocalhub.netlify.app')).toBe(
      'https://langlocalhub.netlify.app',
    );
    expect(await allowedOrigin('https://example.com')).toBeUndefined();
  });

  describe('accounts', () => {
    it('registers, then logs in with a token that is accepted', async () => {
      await send('post', '/register', undefined, newUser).expect(201);
      const { body } = (await send('post', '/login', undefined, {
        email: newUser.email,
        password: newUser.password,
      }).expect(201)) as { body: Body };

      // 403, not 401: the token is valid, but this user is not an admin
      await send('get', '/users', `Bearer ${body.token}`).expect(403);
    });

    it('rejects a wrong password', async () => {
      await send('post', '/register', undefined, newUser).expect(201);
      await send('post', '/login', undefined, {
        email: newUser.email,
        password: 'Wrong123!',
      }).expect(401);
    });

    it('rejects an email that is already registered', async () => {
      await send('post', '/register', undefined, newUser).expect(201);
      await send('post', '/register', undefined, newUser).expect(409);
      expect(registered()).toHaveLength(1);
    });

    it('does not let anyone register as an admin', async () => {
      const attempt = { ...newUser, role: Role.Admin };
      await send('post', '/register', undefined, attempt).expect(400);
      expect(registered()).toHaveLength(0);
    });

    it('lists users for admins without their passwords', async () => {
      await send('post', '/register', undefined, newUser).expect(201);
      const { body } = (await send('get', '/users', admin).expect(200)) as {
        body: Body;
      };

      expect(body).toMatchObject([
        { email: 'admin@example.com' },
        { email: 'user@example.com' },
        { email: newUser.email },
      ]);
      expect(JSON.stringify(body)).not.toContain('password');
    });

    it('rejects an expired or invalid token', async () => {
      await send('get', '/users', tokenFor(Role.Admin, -10)).expect(401);
      await send('get', '/interpreters', 'Bearer nonsense').expect(401);
    });

    it('rejects the token of a deleted account', async () => {
      users.length = 0;
      await send('get', '/users', admin).expect(401);
      await send('get', '/interpreters', admin).expect(401);
    });
  });

  describe('changing roles', () => {
    const pathFor = (id: unknown) => `/users/${String(id)}/role`;
    const userPath = pathFor(accountIds[Role.User]);

    it('makes a user an admin, with effect on their current token', async () => {
      await send('get', '/users', user).expect(403);

      const { body } = (await send('patch', userPath, admin, {
        role: Role.Admin,
      }).expect(200)) as { body: Body };

      expect(body).toMatchObject({
        email: 'user@example.com',
        role: Role.Admin,
      });
      expect(JSON.stringify(body)).not.toContain('password');
      await send('get', '/users', user).expect(200);
    });

    it('removes admin access at once, including to private data', async () => {
      await addInterpreter();
      await send('patch', userPath, admin, { role: Role.Admin }).expect(200);
      const emailSeen = async () =>
        JSON.stringify(
          (await send('get', '/interpreters', user).expect(200)).body,
        ).includes(newInterpreter.email);
      expect(await emailSeen()).toBe(true);

      await send('patch', userPath, admin, { role: Role.User }).expect(200);

      expect(await emailSeen()).toBe(false);
      await send('get', '/users', user).expect(403);
    });

    it('does not let admins change their own role', async () => {
      const id = String(accountIds[Role.Admin]);
      for (const sameId of [id, id.toUpperCase()]) {
        await send('patch', pathFor(sameId), admin, {
          role: Role.User,
        }).expect(403);
      }
      expect(users[0].role).toBe(Role.Admin);
    });

    it('refuses visitors and normal users', async () => {
      const change = { role: Role.Admin };
      await send('patch', userPath, undefined, change).expect(401);
      expect(users[1].role).toBe(Role.User);

      // Someone else's account, so only the admin check can refuse it
      const adminPath = pathFor(accountIds[Role.Admin]);
      await send('patch', adminPath, user, { role: Role.User }).expect(403);
      expect(users[0].role).toBe(Role.Admin);
    });

    it.each([{ role: 'owner' }, {}, { role: 'admin', email: 'x@example.com' }])(
      'rejects %j',
      async (change) => {
        await send('patch', userPath, admin, change).expect(400);
        expect(users[1].role).toBe(Role.User);
      },
    );

    it('reports an unknown or invalid user id', async () => {
      const change = { role: Role.Admin };
      await send('patch', pathFor(MISSING_ID), admin, change).expect(404);
      await send('patch', pathFor('nonsense'), admin, change).expect(400);
    });
  });

  describe('attempt limits', () => {
    const wrongLogin = (visitor: string) =>
      send('post', '/login', undefined, {
        email: newUser.email,
        password: 'Wrong123!',
      }).set('CF-Connecting-IP', visitor);

    it('blocks a visitor after 5 login attempts, but nobody else', async () => {
      for (let attempt = 1; attempt <= 5; attempt++) {
        await wrongLogin('203.0.113.1').expect(401);
      }

      const { body } = (await wrongLogin('203.0.113.1').expect(429)) as {
        body: Body;
      };
      expect(body.message).toContain('Too many attempts');
      await wrongLogin('203.0.113.2').expect(401);
    });

    it('cannot be avoided with a fake X-Forwarded-For address', async () => {
      const attempt = (n: number) =>
        wrongLogin('203.0.113.1').set('X-Forwarded-For', `198.51.100.${n}`);

      for (let n = 1; n <= 5; n++) await attempt(n).expect(401);
      await attempt(6).expect(429);
    });

    it('limits registration', async () => {
      for (let n = 1; n <= 5; n++) {
        const email = `user${n}@example.com`;
        await send('post', '/register', undefined, { ...newUser, email });
      }
      await send('post', '/register', undefined, newUser).expect(429);
      expect(registered()).toHaveLength(5);
    });

    it('does not limit other routes', async () => {
      for (let n = 1; n <= 10; n++) {
        await send('get', '/interpreters').expect(200);
      }
    });
  });

  describe('admin-only routes', () => {
    it.each([
      ['post', '', newInterpreter],
      ['patch', `/${MISSING_ID}`, { type: 'remote' }],
      ['delete', `/${MISSING_ID}`, undefined],
      ['get', `/${MISSING_ID}/calls`, undefined],
      ['post', `/${MISSING_ID}/calls`, newCall],
      ['post', `/${MISSING_ID}/badges`, { badge_name: 'Gold' }],
    ] as const)(
      '%s /interpreters%s refuses visitors and normal users',
      async (method, path, body) => {
        await send(method, `/interpreters${path}`, undefined, body).expect(401);
        await send(method, `/interpreters${path}`, user, body).expect(403);
        expect(interpreters).toHaveLength(0);
      },
    );
  });

  describe('private data', () => {
    const publicFields = [
      '_id',
      'badges',
      'date_joined',
      'first_name',
      'is_active',
      'languages',
      'last_name',
      'performance',
      'type',
    ];

    it('shows visitors and normal users only the public fields', async () => {
      const path = await addInterpreter();

      for (const token of [undefined, user]) {
        const list = await send('get', '/interpreters', token).expect(200);
        const one = await send('get', path, token).expect(200);
        const [first] = list.body as Body[];

        expect(Object.keys(first).sort()).toEqual(publicFields);
        expect(Object.keys(one.body as Body).sort()).toEqual(publicFields);
      }
    });

    it('shows admins the full record', async () => {
      const path = await addInterpreter();
      const { body } = (await send('get', path, admin).expect(200)) as {
        body: Body;
      };

      expect(body).toMatchObject({
        email: newInterpreter.email,
        address: newInterpreter.address,
        calls: [newCall],
      });
    });
  });

  describe('managing interpreters', () => {
    it('lists the newest interpreters first', async () => {
      const joined = (id: string, date: string) => ({
        _id: new Types.ObjectId(id.repeat(24)),
        date_joined: new Date(date),
      });
      interpreters.push(
        joined('a', '2023-05-01'),
        joined('b', '2025-05-01'),
        joined('c', '2021-05-01'),
        // Joined at the same moment as "b", but added later
        joined('d', '2025-05-01'),
      );

      const response = await send('get', '/interpreters').expect(200);

      const order = (response.body as Body[]).map(({ _id }) => _id[0]);
      expect(order).toEqual(['d', 'b', 'a', 'c']);
    });

    it('keeps call and badge dates when the edit form is saved', async () => {
      const path = await addInterpreter();
      const [{ call_id }] = (interpreters[0] as Body).calls;

      // The form sends the lists back without dates
      await send('patch', path, admin, {
        type: 'hybrid',
        calls: [{ ...newCall, call_id, mins: 25 }],
        badges: [{ badge_name: 'Gold' }],
      }).expect(200);

      expect(interpreters[0]).toMatchObject({
        type: 'hybrid',
        calls: [
          { call_id, mins: 25, call_date: new Date('2024-01-01T12:00:00Z') },
        ],
        badges: [{ date_attained: new Date('2023-03-03T12:00:00Z') }],
      });
    });

    it('adds calls and badges, listing the newest call first', async () => {
      const path = await addInterpreter();
      await send('post', `${path}/calls`, admin, {
        ...newCall,
        client_id: 'client-2',
      }).expect(201);
      await send('post', `${path}/badges`, admin, {
        badge_name: 'Silver',
      }).expect(201);

      const calls = await send('get', `${path}/calls`, admin).expect(200);
      const badges = await send('get', `${path}/badges`).expect(200);
      expect(calls.body).toMatchObject([
        { client_id: 'client-2' },
        { client_id: 'client-1' },
      ]);
      expect(badges.body).toMatchObject([
        { badge_name: 'Gold' },
        { badge_name: 'Silver' },
      ]);
    });

    it('deletes an interpreter', async () => {
      const path = await addInterpreter();
      await send('delete', path, admin).expect(204);
      await send('get', path).expect(404);
    });

    it('rejects an email that another interpreter uses', async () => {
      await addInterpreter();
      await send('post', '/interpreters', admin, newInterpreter).expect(409);

      const second = { ...newInterpreter, email: 'second@example.com' };
      const { body } = (await send('post', '/interpreters', admin, second)) as {
        body: Body;
      };
      await send('patch', `/interpreters/${body._id}`, admin, {
        email: newInterpreter.email,
      }).expect(409);
    });

    it.each([
      ['get', '', undefined],
      ['patch', '', { type: 'remote' }],
      ['delete', '', undefined],
      ['post', '/calls', newCall],
      ['post', '/badges', { badge_name: 'Gold' }],
    ] as const)(
      '%s :id%s returns 404 for a missing interpreter',
      (method, path, body) =>
        send(method, `/interpreters/${MISSING_ID}${path}`, admin, body).expect(
          404,
        ),
    );

    it('rejects an id that is not valid', () =>
      send('get', '/interpreters/abc').expect(400));
  });

  describe('validation', () => {
    const { performance, address } = newInterpreter;

    it.each([
      ['a blank name', { first_name: '  ' }],
      ['no address', { address: undefined }],
      ['a blank city', { address: { ...address, city: '' } }],
      ['a rating over 100', { performance: { ...performance, accuracy: 101 } }],
      ['a negative rating', { performance: { ...performance, accuracy: -1 } }],
      ['negative minutes', { calls: [{ ...newCall, mins: -1 }] }],
      ['an unclear yes/no', { calls: [{ ...newCall, billable: 'maybe' }] }],
      ['an unknown field', { nickname: 'G' }],
    ])('rejects an interpreter with %s', async (_, change) => {
      const body = { ...newInterpreter, ...change };
      await send('post', '/interpreters', admin, body).expect(400);
      expect(interpreters).toHaveLength(0);
    });

    it('does not let an update set a required field to null', async () => {
      const path = await addInterpreter();
      await send('patch', path, admin, { first_name: null }).expect(400);
    });
  });
});
