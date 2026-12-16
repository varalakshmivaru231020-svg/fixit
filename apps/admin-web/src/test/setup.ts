import '@testing-library/jest-dom/vitest';

// jsdom lacks these; Radix primitives (Checkbox, Dialog) call them.
class ResizeObserverStub { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;
Element.prototype.scrollIntoView ??= () => {};
Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.releasePointerCapture ??= () => {};

// Under jsdom, Node's Request rejects the environment's AbortSignal ("Expected signal to be an
// instance of AbortSignal"). react-router's data router builds such a Request on every navigation,
// so retry without the signal instead of letting in-test navigations throw.
const NativeRequest = globalThis.Request;
globalThis.Request = new Proxy(NativeRequest, {
  construct(target, args: [RequestInfo | URL, RequestInit?], newTarget) {
    try { return Reflect.construct(target, args, newTarget) as Request; }
    catch (e) {
      const [input, init] = args;
      if (!(e instanceof TypeError) || !init?.signal) throw e;
      const { signal: _unsupported, ...rest } = init;
      return Reflect.construct(target, [input, rest], newTarget) as Request;
    }
  },
});
