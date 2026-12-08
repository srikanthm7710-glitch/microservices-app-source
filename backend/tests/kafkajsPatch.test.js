// Guards the kafkajs idle-CPU fix: no 1 ms timer loop when nothing is queued.
const { RequestQueue } = require('../src/kafkajsPatch');

const schedule = RequestQueue.prototype.scheduleCheckPendingRequests;

afterEach(() => jest.useRealTimers());

test('does not start a timer when nothing is queued or throttled', () => {
  jest.useFakeTimers();
  const queue = { pending: [], throttledUntil: -1, throttleCheckTimeoutId: null };
  schedule.call(queue);
  expect(queue.throttleCheckTimeoutId).toBeNull();
  expect(jest.getTimerCount()).toBe(0);
});

test('still schedules a check when requests are waiting', () => {
  jest.useFakeTimers();
  const queue = {
    pending: [{}],
    throttledUntil: Date.now() + 500,
    throttleCheckTimeoutId: null,
    checkPendingRequests: jest.fn(),
  };
  schedule.call(queue);
  expect(jest.getTimerCount()).toBe(1);
  jest.advanceTimersByTime(500);
  expect(queue.checkPendingRequests).toHaveBeenCalledTimes(1);
});
