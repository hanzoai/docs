declare module 'bun:test' {
  export function test(name: string, fn: () => unknown | Promise<unknown>, timeout?: number): void;
  export namespace test {
    export function skip(name: string, fn: () => unknown | Promise<unknown>): void;
    export function only(name: string, fn: () => unknown | Promise<unknown>): void;
  }
  export function describe(name: string, fn: () => void): void;
  export namespace describe {
    export function skip(name: string, fn: () => void): void;
    export function only(name: string, fn: () => void): void;
  }
  export function beforeAll(fn: () => unknown | Promise<unknown>): void;
  export function afterAll(fn: () => unknown | Promise<unknown>): void;
  export function expect(value: unknown): any;
  export namespace expect {
    export function stringMatching(pattern: string | RegExp): any;
    export function stringContaining(sub: string): any;
    export function objectContaining(obj: Record<string, unknown>): any;
    export function arrayContaining(arr: unknown[]): any;
  }
}
