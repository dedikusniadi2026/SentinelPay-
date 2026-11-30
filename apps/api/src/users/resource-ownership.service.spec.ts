import {NotFoundException } from '@nestjs/common';
import {describe, expect, it} from 'vitest';
import { ResourceOwnershipService } from './resource-ownership.service.js';

describe("ResourceOwnershipService", () => {
  const service = new ResourceOwnershipService();

  it("allows access when resource belongs to authenticated user", () => {
    expect(() =>
      service.assertOwner("user-123", "user-123"),
    ).not.toThrow();
  });

  it("rejects access when resource belongs to another user", () => {
    expect(() =>
      service.assertOwner("user-456", "user-123"),
    ).toThrow(NotFoundException);
  });

  it("rejects access when owner IDs are different", () => {
    expect(() =>
      service.assertOwner("owner-a", "owner-b"),
    ).toThrow(NotFoundException);
  });
});