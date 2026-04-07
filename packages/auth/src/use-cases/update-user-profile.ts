import {
  UserNotFoundError,
  type Id,
  type User,
  type UserRepository,
} from '@repo/core';

export interface UpdateUserProfileRepos {
  users: UserRepository;
}

export type UpdateUserProfilePorts = Record<string, never>;
export type UpdateUserProfileConfig = Record<string, never>;

export interface UpdateUserProfileInput {
  userId: Id;
  name: string;
}

export interface UpdateUserProfileOutput {
  user: User;
}

export class UpdateUserProfile {
  constructor(
    private readonly repos: UpdateUserProfileRepos,
    private readonly _ports: UpdateUserProfilePorts,
    private readonly _config: UpdateUserProfileConfig,
  ) {}

  async execute(
    input: UpdateUserProfileInput,
  ): Promise<UpdateUserProfileOutput> {
    const user = await this.repos.users.findById(input.userId);
    if (!user) throw new UserNotFoundError();

    const updated = await this.repos.users.update(user.id, { name: input.name });
    return { user: updated };
  }
}
