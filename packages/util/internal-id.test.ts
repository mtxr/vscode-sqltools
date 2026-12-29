// Jest resolves the older hoisted uuid, so mimic v14, which reads the global crypto unless it is given random bytes.
jest.mock('uuid', () => ({
  v4: (options?: { random?: Uint8Array }) =>
    options?.random ? jest.requireActual('uuid').v4(options) : (global as any).crypto.randomUUID(),
}));

import generateId from './internal-id';

describe('internal id', () => {
  const descriptor = Object.getOwnPropertyDescriptor(global, 'crypto');

  beforeAll(() => {
    delete (global as any).crypto;
  });

  afterAll(() => {
    if (descriptor) Object.defineProperty(global, 'crypto', descriptor);
  });

  it('generates unique ids when there is no global crypto', () => {
    const id = generateId();
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(generateId()).not.toBe(id);
  });
});
