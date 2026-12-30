import {
  BadRequestException,
  ConflictException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service';
import { User } from './user.schema';

const registration = {
  firstName: 'Ada',
  lastName: 'Obi',
  email: 'Ada@Example.com',
  password: 'Abcdef1!',
};

describe('AuthService', () => {
  let service: AuthService;
  const findUser = jest.fn();
  const userModel = {
    findOne: jest.fn(() => ({ exec: findUser })),
    create: jest.fn(),
  };
  const jwtService = { signAsync: jest.fn().mockResolvedValue('signed-token') };

  beforeEach(async () => {
    jest.clearAllMocks();
    findUser.mockResolvedValue(null);
    userModel.create.mockImplementation((user: object) =>
      Promise.resolve({ ...user, _id: 'user-id', role: 'user' }),
    );

    const module = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: getModelToken(User.name), useValue: userModel },
        { provide: JwtService, useValue: jwtService },
      ],
    }).compile();
    service = module.get(AuthService);
  });

  describe('register', () => {
    it('stores a lowercase email and a hashed password', async () => {
      await service.register(registration);

      const [[saved]] = userModel.create.mock.calls as [
        [{ email: string; password: string }],
      ];
      expect(saved.email).toBe('ada@example.com');
      expect(saved.password).not.toBe(registration.password);
      expect(await bcrypt.compare(registration.password, saved.password)).toBe(
        true,
      );
    });

    it('returns a token but never the password', async () => {
      const result = await service.register(registration);

      expect(result).toMatchObject({ token: 'signed-token', role: 'user' });
      expect(JSON.stringify(result)).not.toContain('password');
    });

    it('rejects an email that is already registered', async () => {
      findUser.mockResolvedValue({ email: 'ada@example.com' });

      await expect(service.register(registration)).rejects.toThrow(
        ConflictException,
      );
      expect(userModel.create).not.toHaveBeenCalled();
    });

    it('reports a conflict when two sign-ups use the same email at once', async () => {
      userModel.create.mockRejectedValue({ code: 11000 });

      await expect(service.register(registration)).rejects.toThrow(
        ConflictException,
      );
    });

    it('does not disguise other database errors as conflicts', async () => {
      const failure = new Error('database unavailable');
      userModel.create.mockRejectedValue(failure);

      await expect(service.register(registration)).rejects.toBe(failure);
    });

    it.each(['Abcdef1#', 'Abcdef1!', 'Pass-word1'])(
      'accepts the strong password %s',
      async (password) => {
        await expect(
          service.register({ ...registration, password }),
        ).resolves.toBeDefined();
      },
    );

    it.each([
      ['no uppercase letter', 'abcdef1!'],
      ['no lowercase letter', 'ABCDEF1!'],
      ['no number', 'Abcdefg!'],
      ['no symbol', 'Abcdefg1'],
      ['only a space as its symbol', 'Abcdef1 '],
      ['fewer than 8 characters', 'Abc1!'],
    ])('rejects a password with %s', async (_, password) => {
      await expect(
        service.register({ ...registration, password }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('login', () => {
    const credentials = { email: 'ADA@example.com', password: 'Abcdef1!' };

    it('puts the user id and role in the token', async () => {
      findUser.mockResolvedValue({
        _id: 'user-id',
        email: 'ada@example.com',
        role: 'admin',
        password: await bcrypt.hash(credentials.password, 4),
      });

      await expect(service.login(credentials)).resolves.toMatchObject({
        token: 'signed-token',
      });
      expect(userModel.findOne).toHaveBeenCalledWith({
        email: 'ada@example.com',
      });
      expect(jwtService.signAsync).toHaveBeenCalledWith({
        sub: 'user-id',
        email: 'ada@example.com',
        role: 'admin',
      });
    });

    it('gives the same error for an unknown email and a wrong password', async () => {
      const expected = new UnauthorizedException('Invalid email or password');
      await expect(service.login(credentials)).rejects.toThrow(expected);

      findUser.mockResolvedValue({
        password: await bcrypt.hash('Different1!', 4),
      });
      await expect(service.login(credentials)).rejects.toThrow(expected);
    });
  });
});
