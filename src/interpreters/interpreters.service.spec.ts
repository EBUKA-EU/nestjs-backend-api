import { ConflictException, NotFoundException } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { BadgeDto, CallDto } from './dto/create-interpreter.dto';
import { Badge, Call, Interpreter } from './interpreter.schema';
import { InterpretersService } from './interpreters.service';

const UUID = /^[0-9a-f-]{36}$/;
const id = '507f1f77bcf86cd799439011';
const january = new Date('2024-01-01');
const february = new Date('2024-02-02');

// What the frontend's edit form sends: no dates
const call = (call_id?: string) => ({ call_id, client_id: 'c1' }) as CallDto;
const badge = (badge_name: string) => ({ badge_name }) as BadgeDto;

describe('InterpretersService', () => {
  let service: InterpretersService;
  const findStored = jest.fn();
  const saveUpdate = jest.fn();
  const model = {
    create: jest.fn(),
    findById: jest.fn(() => ({ lean: () => ({ exec: findStored }) })),
    findByIdAndUpdate: jest.fn(() => ({ exec: saveUpdate })),
  };

  // The fields the last update wrote to the database
  const written = () => {
    const [, update] = model.findByIdAndUpdate.mock.lastCall as unknown as [
      string,
      { $set: { calls: Call[]; badges: Badge[] } },
    ];
    return update.$set;
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    jest.useFakeTimers({ now: new Date('2026-06-15') });
    saveUpdate.mockResolvedValue({ _id: id });
    findStored.mockResolvedValue({
      calls: [
        { call_id: 'one', call_date: january },
        { call_id: 'two', call_date: february },
      ],
      badges: [{ badge_name: 'Gold', date_attained: january }],
    });

    const module = await Test.createTestingModule({
      providers: [
        InterpretersService,
        { provide: getModelToken(Interpreter.name), useValue: model },
      ],
    }).compile();
    service = module.get(InterpretersService);
  });

  afterEach(() => jest.useRealTimers());

  describe('updating calls and badges', () => {
    it('keeps the stored dates, even if the order changes', async () => {
      await service.updateInterpreter(id, {
        calls: [call('two'), call('one')],
        badges: [badge('Gold')],
      });

      expect(written().calls).toMatchObject([
        { call_id: 'two', call_date: february },
        { call_id: 'one', call_date: january },
      ]);
      expect(written().badges).toMatchObject([
        { badge_name: 'Gold', date_attained: january },
      ]);
    });

    it('gives new entries an id and the current date', async () => {
      await service.updateInterpreter(id, {
        calls: [call('one'), call()],
        badges: [badge('Silver')],
      });

      expect(written().calls[1].call_id).toMatch(UUID);
      expect(written().calls[1].call_date).toEqual(new Date());
      expect(written().badges[0].date_attained).toEqual(new Date());
    });

    it('never stores the same call id twice', async () => {
      await service.updateInterpreter(id, {
        calls: [call('one'), call('one')],
      });

      const ids = written().calls.map(({ call_id }) => call_id);
      expect(new Set(ids).size).toBe(2);
    });

    it('leaves both lists alone when neither is sent', async () => {
      await service.updateInterpreter(id, { type: 'remote' });

      expect(written()).toEqual({ type: 'remote' });
    });
  });

  it('ignores attempts to change the id or join date', async () => {
    await service.updateInterpreter(id, {
      interpreter_id: 'changed',
      date_joined: '2000-01-01',
      type: 'remote',
    });

    expect(written()).toEqual({ type: 'remote' });
  });

  it('reports a missing interpreter', async () => {
    saveUpdate.mockResolvedValue(null);
    findStored.mockResolvedValue(null);

    await expect(
      service.updateInterpreter(id, { type: 'remote' }),
    ).rejects.toThrow(NotFoundException);
    await expect(
      service.updateInterpreter(id, { calls: [call('one')] }),
    ).rejects.toThrow(NotFoundException);
  });

  it('reports a duplicate email, but not other errors, as a conflict', async () => {
    saveUpdate.mockRejectedValueOnce({ code: 11000 });
    await expect(
      service.updateInterpreter(id, { email: 'taken@example.com' }),
    ).rejects.toThrow(ConflictException);

    const failure = new Error('database unavailable');
    saveUpdate.mockRejectedValueOnce(failure);
    await expect(
      service.updateInterpreter(id, { type: 'remote' }),
    ).rejects.toBe(failure);
  });
});
