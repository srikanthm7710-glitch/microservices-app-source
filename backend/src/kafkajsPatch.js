// Fix for a CPU bug in kafkajs 2.2.4 (the library is no longer maintained, so no upstream fix).
//
// RequestQueue.scheduleCheckPendingRequests() sets a timer for (throttledUntil - now). When
// nothing is throttled that number is negative, Node turns it into a 1 ms timer, the timer
// calls checkPendingRequests(), which schedules the next 1 ms timer... forever. Each Kafka
// connection then wakes up ~1000 times a second while idle, which showed up as ~50% CPU
// per backend pod and stopped the autoscaler from scaling back down.
//
// Fix: only schedule a check when there is something to do (queued requests, or an active
// throttle). push() calls this method again whenever a request is queued, so nothing is lost.
const RequestQueue = require('kafkajs/src/network/requestQueue');

const original = RequestQueue.prototype.scheduleCheckPendingRequests;

RequestQueue.prototype.scheduleCheckPendingRequests = function scheduleCheckPendingRequests() {
  const throttled = this.throttledUntil > Date.now();
  if (this.pending.length === 0 && !throttled) return;
  return original.call(this);
};

module.exports = { RequestQueue };
