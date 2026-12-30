import { Test } from '@nestjs/testing';
import { Role } from '../auth/roles.enum';
import { InterpretersController } from './interpreters.controller';
import { InterpretersService } from './interpreters.service';

describe('InterpretersController', () => {
  let controller: InterpretersController;
  const service = { findAll: jest.fn(), findOne: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module = await Test.createTestingModule({
      controllers: [InterpretersController],
      providers: [{ provide: InterpretersService, useValue: service }],
    }).compile();
    controller = module.get(InterpretersController);
  });

  it.each([
    ['a visitor', {}, false],
    ['a normal user', { user: { role: Role.User } }, false],
    ['an admin', { user: { role: Role.Admin } }, true],
  ])('asks for private data only for an admin: %s', async (_, request, all) => {
    await controller.findAll(request);
    await controller.findOne('some-id', request);

    expect(service.findAll).toHaveBeenCalledWith(all);
    expect(service.findOne).toHaveBeenCalledWith('some-id', all);
  });
});
