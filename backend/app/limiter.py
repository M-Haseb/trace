"""In-memory sliding-window rate limits (one server process)."""
import math
import time
from collections import deque


class RateLimiter:
    def __init__(self, per_client, overall, window=60.0, clock=time.monotonic):
        self.per_client, self.overall = per_client, overall
        self.window, self.clock = window, clock
        self.clients = {}
        self.all = deque()

    def _trim(self, hits, now):
        while hits and now - hits[0] >= self.window:
            hits.popleft()

    def check(self, client):
        """Record a request. Return 0 if allowed, else seconds to wait."""
        now = self.clock()
        self._trim(self.all, now)
        for key in list(self.clients):
            self._trim(self.clients[key], now)
            if not self.clients[key]:
                del self.clients[key]
        mine = self.clients.get(client, deque())
        for hits, limit in ((mine, self.per_client), (self.all, self.overall)):
            if len(hits) >= limit:
                return max(1, math.ceil(self.window - (now - hits[0])))
        mine.append(now)
        self.clients[client] = mine
        self.all.append(now)
        return 0
