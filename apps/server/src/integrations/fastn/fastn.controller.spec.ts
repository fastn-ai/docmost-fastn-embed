import { ForbiddenException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { User, Workspace } from '@docmost/db/types/entity.types';
import WorkspaceAbilityFactory from '../../core/casl/abilities/workspace-ability.factory';
import { UserRole } from '../../common/helpers/types/permission';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { FastnController } from './fastn.controller';

const workspace = { id: 'ws-1', name: 'Acme' } as Workspace;
const user = (role: UserRole) => ({ id: `user-${role}`, role }) as User;

function setup(enabled = true) {
  const fastnService = {
    isEnabled: () => enabled,
    mintToken: jest.fn().mockResolvedValue({
      token: 'tok',
      baseUrl: 'https://api.fastn.test',
      configId: null,
      expiresIn: 3600,
    }),
  };
  const controller = new FastnController(
    fastnService as any,
    new WorkspaceAbilityFactory(),
  );
  const res = { header: jest.fn() };
  return { controller, fastnService, res };
}

describe('FastnController', () => {
  it('requires a signed-in session on every route', () => {
    const guards = Reflect.getMetadata(GUARDS_METADATA, FastnController);
    expect(guards).toContain(JwtAuthGuard);
  });

  it('refuses a workspace member', async () => {
    const { controller, fastnService, res } = setup();
    await expect(
      controller.token(user(UserRole.MEMBER), workspace, res as any),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      controller.status(user(UserRole.MEMBER), workspace),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(fastnService.mintToken).not.toHaveBeenCalled();
  });

  it('reports whether fastn is configured', async () => {
    await expect(
      setup(false).controller.status(user(UserRole.ADMIN), workspace),
    ).resolves.toEqual({ enabled: false });
    await expect(
      setup(true).controller.status(user(UserRole.ADMIN), workspace),
    ).resolves.toEqual({ enabled: true });
  });

  it('returns the token with no-store for an admin', async () => {
    const { controller, res } = setup();
    await expect(
      controller.token(user(UserRole.ADMIN), workspace, res as any),
    ).resolves.toMatchObject({ token: 'tok' });
    expect(res.header).toHaveBeenCalledWith('Cache-Control', 'no-store');
  });
});
