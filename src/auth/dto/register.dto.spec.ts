import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { RegisterDto } from './register.dto';

const invalidFields = async (changes: Partial<RegisterDto>) => {
  const dto = plainToInstance(RegisterDto, {
    firstName: 'Ada',
    lastName: 'Obi',
    email: 'ada@example.com',
    password: 'Abcdef1!',
    ...changes,
  });
  return (await validate(dto)).map((error) => error.property);
};

describe('RegisterDto', () => {
  it.each(["O'Brien", 'O\u2019Neil', 'José', 'Mary-Jane', 'St. John', 'Чукву'])(
    'accepts the name %s',
    async (lastName) => {
      expect(await invalidFields({ lastName })).toEqual([]);
    },
  );

  it.each(['A_[]^', 'Ann1', '    ', '-Ann', 'A'])(
    'rejects the name "%s"',
    async (firstName) => {
      expect(await invalidFields({ firstName })).toEqual(['firstName']);
    },
  );

  it('rejects an invalid email', async () => {
    expect(await invalidFields({ email: 'not-an-email' })).toEqual(['email']);
  });
});
